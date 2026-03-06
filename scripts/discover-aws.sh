#!/bin/bash
#
# AWS Infrastructure Discovery Script
# Generates a JSON graph of all AWS resources and their relationships
# for use with the AWS Infra Graph Dashboard.
#
# Prerequisites:
#   - AWS CLI v2 configured with appropriate permissions
#   - jq installed (brew install jq / apt install jq)
#
# Usage:
#   chmod +x discover-aws.sh
#   ./discover-aws.sh [region]
#
# Output: discovery-output.json

set -euo pipefail

REGION="${1:-$(aws configure get region 2>/dev/null || echo 'us-east-1')}"
OUTPUT="discovery-output.json"
ACCOUNT_ID=$(aws sts get-caller-identity --query 'Account' --output text 2>/dev/null || echo "unknown")
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

echo "============================================="
echo "  AWS Infrastructure Discovery"
echo "  Account: $ACCOUNT_ID"
echo "  Region:  $REGION"
echo "  Time:    $TIMESTAMP"
echo "============================================="
echo ""

# Temp files
NODES_FILE=$(mktemp)
EDGES_FILE=$(mktemp)
echo "[]" > "$NODES_FILE"
echo "[]" > "$EDGES_FILE"

add_node() {
  local id="$1" service="$2" name="$3" arn="$4" metadata="$5" tags="${6:-{}}"
  jq --arg id "$id" --arg svc "$service" --arg name "$name" --arg arn "$arn" \
     --argjson meta "$metadata" --argjson tags "$tags" \
     '. += [{"id":$id,"service":$svc,"name":$name,"arn":$arn,"region":"'"$REGION"'","metadata":$meta,"tags":$tags,"discovery_source":["aws-cli"]}]' \
     "$NODES_FILE" > "$NODES_FILE.tmp" && mv "$NODES_FILE.tmp" "$NODES_FILE"
}

add_edge() {
  local source="$1" target="$2" relation="$3" confidence="${4:-0.9}" evidence="${5:-[\"aws-cli\"]}"
  # Only add edge if both source and target exist
  local src_exists=$(jq --arg id "$source" '[.[] | select(.id == $id)] | length' "$NODES_FILE")
  local tgt_exists=$(jq --arg id "$target" '[.[] | select(.id == $id)] | length' "$NODES_FILE")
  if [ "$src_exists" -gt 0 ] && [ "$tgt_exists" -gt 0 ]; then
    jq --arg src "$source" --arg tgt "$target" --arg rel "$relation" \
       --argjson conf "$confidence" --argjson ev "$evidence" \
       '. += [{"source":$src,"target":$tgt,"relation_type":$rel,"confidence":$conf,"evidence":$ev}]' \
       "$EDGES_FILE" > "$EDGES_FILE.tmp" && mv "$EDGES_FILE.tmp" "$EDGES_FILE"
  fi
}

# Helper to safely get tags as JSON
get_tags_json() {
  local tags_raw="$1"
  if [ -z "$tags_raw" ] || [ "$tags_raw" = "null" ] || [ "$tags_raw" = "None" ]; then
    echo "{}"
  else
    echo "$tags_raw" | jq -c 'if type == "array" then (map({(.Key // .key): (.Value // .value)}) | add // {}) else . end' 2>/dev/null || echo "{}"
  fi
}

# ============================================================
# 1. LAMBDA FUNCTIONS
# ============================================================
echo "[1/13] Discovering Lambda functions..."
LAMBDA_FUNCS=$(aws lambda list-functions --region "$REGION" --query 'Functions[*]' --output json 2>/dev/null || echo "[]")
LAMBDA_COUNT=$(echo "$LAMBDA_FUNCS" | jq 'length')
echo "  Found $LAMBDA_COUNT Lambda functions"

echo "$LAMBDA_FUNCS" | jq -c '.[]' | while read -r func; do
  fname=$(echo "$func" | jq -r '.FunctionName')
  farn=$(echo "$func" | jq -r '.FunctionArn')
  runtime=$(echo "$func" | jq -r '.Runtime // "container"')
  memory=$(echo "$func" | jq -r '.MemorySize')
  timeout=$(echo "$func" | jq -r '.Timeout')
  vpc_id=$(echo "$func" | jq -r '.VpcConfig.VpcId // "none"')
  
  node_id="lambda-${fname}"
  meta=$(jq -n --arg rt "$runtime" --arg mem "$memory" --arg to "$timeout" --arg vpc "$vpc_id" \
    '{runtime:$rt, memory:($mem|tonumber), timeout:($to|tonumber), vpc:$vpc}')
  
  # Get tags
  tags_raw=$(aws lambda list-tags --resource "$farn" --region "$REGION" --query 'Tags' --output json 2>/dev/null || echo "{}")
  tags_json=$(echo "$tags_raw" | jq -c '.' 2>/dev/null || echo "{}")
  
  add_node "$node_id" "lambda" "$fname" "$farn" "$meta" "$tags_json"

  # Discover event source mappings (SQS, DynamoDB Streams, Kinesis, etc.)
  mappings=$(aws lambda list-event-source-mappings --function-name "$fname" --region "$REGION" --query 'EventSourceMappings[*]' --output json 2>/dev/null || echo "[]")
  echo "$mappings" | jq -c '.[]' | while read -r mapping; do
    event_arn=$(echo "$mapping" | jq -r '.EventSourceArn // ""')
    if [[ "$event_arn" == *":sqs:"* ]]; then
      queue_name=$(echo "$event_arn" | awk -F: '{print $NF}')
      add_edge "sqs-${queue_name}" "$node_id" "triggers" 1.0 '["event_source_mapping"]'
    elif [[ "$event_arn" == *":dynamodb:"* ]]; then
      table_name=$(echo "$event_arn" | awk -F'/' '{print $2}')
      add_edge "ddb-${table_name}" "$node_id" "triggers" 1.0 '["dynamodb_stream"]'
    fi
  done

  # Check environment variables for service references
  env_vars=$(echo "$func" | jq -r '.Environment.Variables // {} | keys[]' 2>/dev/null || true)
  for var in $env_vars; do
    var_upper=$(echo "$var" | tr '[:lower:]' '[:upper:]')
    case "$var_upper" in
      *RDS*|*DATABASE*|*DB_HOST*|*POSTGRES*|*MYSQL*)
        # Will try to match later
        ;;
      *SQS*|*QUEUE*)
        ;;
      *S3*|*BUCKET*)
        ;;
      *DYNAMODB*|*TABLE*)
        ;;
      *REDIS*|*ELASTICACHE*|*CACHE*)
        ;;
    esac
  done
done

# ============================================================
# 2. API GATEWAY
# ============================================================
echo "[2/13] Discovering API Gateways..."

# REST APIs
REST_APIS=$(aws apigateway get-rest-apis --region "$REGION" --query 'items[*]' --output json 2>/dev/null || echo "[]")
echo "$REST_APIS" | jq -c '.[]' | while read -r api; do
  api_id=$(echo "$api" | jq -r '.id')
  api_name=$(echo "$api" | jq -r '.name')
  api_type=$(echo "$api" | jq -r '.endpointConfiguration.types[0] // "REGIONAL"')
  
  node_id="apigw-${api_id}"
  meta=$(jq -n --arg type "$api_type" --arg id "$api_id" '{type:$type, api_id:$id}')
  tags_raw=$(echo "$api" | jq -c '.tags // {}')
  
  add_node "$node_id" "apigateway" "$api_name" "arn:aws:apigateway:${REGION}::/restapis/${api_id}" "$meta" "$tags_raw"
  
  # Get resources and integrations
  resources=$(aws apigateway get-resources --rest-api-id "$api_id" --region "$REGION" --query 'items[*]' --output json 2>/dev/null || echo "[]")
  echo "$resources" | jq -c '.[]' | while read -r resource; do
    resource_id=$(echo "$resource" | jq -r '.id')
    methods=$(echo "$resource" | jq -r '.resourceMethods // {} | keys[]' 2>/dev/null || true)
    for method in $methods; do
      integration=$(aws apigateway get-integration --rest-api-id "$api_id" --resource-id "$resource_id" --http-method "$method" --region "$REGION" 2>/dev/null || echo "{}")
      int_uri=$(echo "$integration" | jq -r '.uri // ""')
      
      if [[ "$int_uri" == *"lambda"* ]]; then
        # Extract Lambda function name from integration URI
        lambda_name=$(echo "$int_uri" | grep -oP '(?<=function:)[^/]+' | head -1 || true)
        if [ -n "$lambda_name" ]; then
          add_edge "$node_id" "lambda-${lambda_name}" "triggers" 1.0 '["api_integration"]'
        fi
      fi
    done
  done
done

# HTTP APIs (API Gateway v2)
HTTP_APIS=$(aws apigatewayv2 get-apis --region "$REGION" --query 'Items[*]' --output json 2>/dev/null || echo "[]")
echo "$HTTP_APIS" | jq -c '.[]' | while read -r api; do
  api_id=$(echo "$api" | jq -r '.ApiId')
  api_name=$(echo "$api" | jq -r '.Name')
  protocol=$(echo "$api" | jq -r '.ProtocolType')
  
  node_id="apigw-v2-${api_id}"
  meta=$(jq -n --arg protocol "$protocol" --arg id "$api_id" '{protocol:$protocol, api_id:$id}')
  tags_raw=$(echo "$api" | jq -c '.Tags // {}')
  
  add_node "$node_id" "apigateway" "$api_name" "arn:aws:apigateway:${REGION}::/apis/${api_id}" "$meta" "$tags_raw"
  
  # Get integrations
  integrations=$(aws apigatewayv2 get-integrations --api-id "$api_id" --region "$REGION" --query 'Items[*]' --output json 2>/dev/null || echo "[]")
  echo "$integrations" | jq -c '.[]' | while read -r int; do
    int_uri=$(echo "$int" | jq -r '.IntegrationUri // ""')
    if [[ "$int_uri" == *"lambda"* ]]; then
      lambda_name=$(echo "$int_uri" | grep -oP '(?<=function:)[^/]+' | head -1 || true)
      if [ -n "$lambda_name" ]; then
        add_edge "$node_id" "lambda-${lambda_name}" "triggers" 1.0 '["api_integration"]'
      fi
    fi
  done
done

API_COUNT=$(echo "$REST_APIS" | jq 'length')
HTTP_COUNT=$(echo "$HTTP_APIS" | jq 'length')
echo "  Found $API_COUNT REST APIs, $HTTP_COUNT HTTP APIs"

# ============================================================
# 3. STEP FUNCTIONS
# ============================================================
echo "[3/13] Discovering Step Functions..."
SFN_MACHINES=$(aws stepfunctions list-state-machines --region "$REGION" --query 'stateMachines[*]' --output json 2>/dev/null || echo "[]")
SFN_COUNT=$(echo "$SFN_MACHINES" | jq 'length')
echo "  Found $SFN_COUNT state machines"

echo "$SFN_MACHINES" | jq -c '.[]' | while read -r sm; do
  sm_name=$(echo "$sm" | jq -r '.name')
  sm_arn=$(echo "$sm" | jq -r '.stateMachineArn')
  sm_type=$(echo "$sm" | jq -r '.type')
  
  node_id="sfn-${sm_name}"
  
  # Get definition to find Lambda invocations
  sm_def=$(aws stepfunctions describe-state-machine --state-machine-arn "$sm_arn" --region "$REGION" 2>/dev/null || echo "{}")
  definition=$(echo "$sm_def" | jq -r '.definition // ""')
  states_count=$(echo "$definition" | jq '.States | length' 2>/dev/null || echo "0")
  
  meta=$(jq -n --arg type "$sm_type" --argjson states "$states_count" '{type:$type, states:$states}')
  tags_raw=$(aws stepfunctions list-tags-for-resource --resource-arn "$sm_arn" --region "$REGION" --query 'tags' --output json 2>/dev/null || echo "[]")
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "stepfunctions" "$sm_name" "$sm_arn" "$meta" "$tags_json"
  
  # Parse definition for Lambda ARNs
  echo "$definition" | grep -oP '"arn:aws:lambda:[^"]+:function:[^"]+' 2>/dev/null | while read -r lambda_arn; do
    lambda_name=$(echo "$lambda_arn" | awk -F: '{print $NF}')
    add_edge "$node_id" "lambda-${lambda_name}" "triggers" 1.0 '["state_machine_definition"]'
  done
  
  # Parse for SQS
  echo "$definition" | grep -oP '"arn:aws:sqs:[^"]+:[^"]+' 2>/dev/null | while read -r sqs_arn; do
    queue_name=$(echo "$sqs_arn" | awk -F: '{print $NF}')
    add_edge "$node_id" "sqs-${queue_name}" "publishes" 0.95 '["state_machine_definition"]'
  done
done

# ============================================================
# 4. EC2 INSTANCES
# ============================================================
echo "[4/13] Discovering EC2 instances..."
EC2_INSTANCES=$(aws ec2 describe-instances --region "$REGION" --query 'Reservations[*].Instances[*]' --output json 2>/dev/null || echo "[[]]")
EC2_FLAT=$(echo "$EC2_INSTANCES" | jq '[.[][]]')
EC2_COUNT=$(echo "$EC2_FLAT" | jq 'length')
echo "  Found $EC2_COUNT EC2 instances"

echo "$EC2_FLAT" | jq -c '.[]' | while read -r inst; do
  inst_id=$(echo "$inst" | jq -r '.InstanceId')
  inst_type=$(echo "$inst" | jq -r '.InstanceType')
  state=$(echo "$inst" | jq -r '.State.Name')
  vpc=$(echo "$inst" | jq -r '.VpcId // "none"')
  name_tag=$(echo "$inst" | jq -r '.Tags[]? | select(.Key=="Name") | .Value' 2>/dev/null || echo "$inst_id")
  
  node_id="ec2-${inst_id}"
  meta=$(jq -n --arg type "$inst_type" --arg state "$state" --arg vpc "$vpc" \
    '{instance_type:$type, state:$state, vpc:$vpc}')
  tags_raw=$(echo "$inst" | jq -c '.Tags // []')
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "ec2" "${name_tag:-$inst_id}" "arn:aws:ec2:${REGION}:${ACCOUNT_ID}:instance/${inst_id}" "$meta" "$tags_json"
done

# ============================================================
# 5. ECS CLUSTERS & SERVICES
# ============================================================
echo "[5/13] Discovering ECS clusters..."
ECS_CLUSTERS=$(aws ecs list-clusters --region "$REGION" --query 'clusterArns[*]' --output json 2>/dev/null || echo "[]")
ECS_COUNT=$(echo "$ECS_CLUSTERS" | jq 'length')
echo "  Found $ECS_COUNT ECS clusters"

echo "$ECS_CLUSTERS" | jq -r '.[]' | while read -r cluster_arn; do
  cluster_name=$(echo "$cluster_arn" | awk -F/ '{print $NF}')
  
  cluster_detail=$(aws ecs describe-clusters --clusters "$cluster_arn" --region "$REGION" --query 'clusters[0]' --output json 2>/dev/null || echo "{}")
  services_count=$(echo "$cluster_detail" | jq -r '.activeServicesCount // 0')
  tasks_count=$(echo "$cluster_detail" | jq -r '.runningTasksCount // 0')
  
  node_id="ecs-${cluster_name}"
  meta=$(jq -n --argjson svc "$services_count" --argjson tasks "$tasks_count" \
    '{services:$svc, tasks_running:$tasks}')
  tags_raw=$(echo "$cluster_detail" | jq -c '.tags // []')
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "ecs" "$cluster_name" "$cluster_arn" "$meta" "$tags_json"
  
  # Discover services in cluster for task definition env vars
  services=$(aws ecs list-services --cluster "$cluster_arn" --region "$REGION" --query 'serviceArns[*]' --output json 2>/dev/null || echo "[]")
  echo "$services" | jq -r '.[]' | head -10 | while read -r svc_arn; do
    svc_detail=$(aws ecs describe-services --cluster "$cluster_arn" --services "$svc_arn" --region "$REGION" --query 'services[0]' --output json 2>/dev/null || echo "{}")
    task_def=$(echo "$svc_detail" | jq -r '.taskDefinition // ""')
    
    if [ -n "$task_def" ] && [ "$task_def" != "" ]; then
      td_detail=$(aws ecs describe-task-definition --task-definition "$task_def" --region "$REGION" 2>/dev/null || echo "{}")
      # Check container env vars for service references
      echo "$td_detail" | jq -r '.taskDefinition.containerDefinitions[]?.environment[]?.value // ""' 2>/dev/null | while read -r val; do
        if [[ "$val" == *"rds.amazonaws.com"* ]] || [[ "$val" == *"postgres"* ]] || [[ "$val" == *"mysql"* ]]; then
          # Try to match RDS instances
          true  # Will be matched in edge inference phase
        fi
      done
    fi
  done
done

# ============================================================
# 6. EKS CLUSTERS
# ============================================================
echo "[6/13] Discovering EKS clusters..."
EKS_CLUSTERS=$(aws eks list-clusters --region "$REGION" --query 'clusters[*]' --output json 2>/dev/null || echo "[]")
EKS_COUNT=$(echo "$EKS_CLUSTERS" | jq 'length')
echo "  Found $EKS_COUNT EKS clusters"

echo "$EKS_CLUSTERS" | jq -r '.[]' | while read -r cluster_name; do
  cluster_detail=$(aws eks describe-cluster --name "$cluster_name" --region "$REGION" --query 'cluster' --output json 2>/dev/null || echo "{}")
  version=$(echo "$cluster_detail" | jq -r '.version // "unknown"')
  cluster_arn=$(echo "$cluster_detail" | jq -r '.arn // ""')
  
  node_id="eks-${cluster_name}"
  meta=$(jq -n --arg ver "$version" '{version:$ver}')
  tags_raw=$(echo "$cluster_detail" | jq -c '.tags // {}')
  
  add_node "$node_id" "eks" "$cluster_name" "$cluster_arn" "$meta" "$tags_raw"
done

# ============================================================
# 7. RDS INSTANCES & CLUSTERS
# ============================================================
echo "[7/13] Discovering RDS instances..."
RDS_INSTANCES=$(aws rds describe-db-instances --region "$REGION" --query 'DBInstances[*]' --output json 2>/dev/null || echo "[]")
RDS_COUNT=$(echo "$RDS_INSTANCES" | jq 'length')
echo "  Found $RDS_COUNT RDS instances"

echo "$RDS_INSTANCES" | jq -c '.[]' | while read -r db; do
  db_id=$(echo "$db" | jq -r '.DBInstanceIdentifier')
  engine=$(echo "$db" | jq -r '.Engine')
  version=$(echo "$db" | jq -r '.EngineVersion')
  class=$(echo "$db" | jq -r '.DBInstanceClass')
  multi_az=$(echo "$db" | jq -r '.MultiAZ')
  db_arn=$(echo "$db" | jq -r '.DBInstanceArn')
  
  node_id="rds-${db_id}"
  meta=$(jq -n --arg eng "$engine" --arg ver "$version" --arg cls "$class" --arg maz "$multi_az" \
    '{engine:$eng, version:$ver, instance_class:$cls, multi_az:($maz == "true")}')
  
  tags_raw=$(aws rds list-tags-for-resource --resource-name "$db_arn" --region "$REGION" --query 'TagList' --output json 2>/dev/null || echo "[]")
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "rds" "$db_id" "$db_arn" "$meta" "$tags_json"
done

# ============================================================
# 8. DYNAMODB TABLES
# ============================================================
echo "[8/13] Discovering DynamoDB tables..."
DDB_TABLES=$(aws dynamodb list-tables --region "$REGION" --query 'TableNames[*]' --output json 2>/dev/null || echo "[]")
DDB_COUNT=$(echo "$DDB_TABLES" | jq 'length')
echo "  Found $DDB_COUNT DynamoDB tables"

echo "$DDB_TABLES" | jq -r '.[]' | while read -r table_name; do
  table_detail=$(aws dynamodb describe-table --table-name "$table_name" --region "$REGION" --query 'Table' --output json 2>/dev/null || echo "{}")
  table_arn=$(echo "$table_detail" | jq -r '.TableArn // ""')
  billing=$(echo "$table_detail" | jq -r '.BillingModeSummary.BillingMode // "PROVISIONED"')
  item_count=$(echo "$table_detail" | jq -r '.ItemCount // 0')
  gsi_count=$(echo "$table_detail" | jq '.GlobalSecondaryIndexes // [] | length')
  has_stream=$(echo "$table_detail" | jq -r '.StreamSpecification.StreamEnabled // false')
  
  node_id="ddb-${table_name}"
  meta=$(jq -n --arg bill "$billing" --argjson items "$item_count" --argjson gsi "$gsi_count" --arg stream "$has_stream" \
    '{billing_mode:$bill, items:$items, gsi_count:$gsi, streams:($stream == "true")}')
  
  tags_raw=$(aws dynamodb list-tags-of-resource --resource-arn "$table_arn" --region "$REGION" --query 'Tags' --output json 2>/dev/null || echo "[]")
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "dynamodb" "$table_name" "$table_arn" "$meta" "$tags_json"
done

# ============================================================
# 9. DOCUMENTDB CLUSTERS
# ============================================================
echo "[9/13] Discovering DocumentDB clusters..."
DOCDB_CLUSTERS=$(aws docdb describe-db-clusters --region "$REGION" --query 'DBClusters[?Engine==`docdb`]' --output json 2>/dev/null || echo "[]")
DOCDB_COUNT=$(echo "$DOCDB_CLUSTERS" | jq 'length')
echo "  Found $DOCDB_COUNT DocumentDB clusters"

echo "$DOCDB_CLUSTERS" | jq -c '.[]' | while read -r cluster; do
  cluster_id=$(echo "$cluster" | jq -r '.DBClusterIdentifier')
  cluster_arn=$(echo "$cluster" | jq -r '.DBClusterArn')
  version=$(echo "$cluster" | jq -r '.EngineVersion')
  members=$(echo "$cluster" | jq '.DBClusterMembers | length')
  
  node_id="docdb-${cluster_id}"
  meta=$(jq -n --arg ver "$version" --argjson inst "$members" '{engine_version:$ver, instances:$inst}')
  
  add_node "$node_id" "documentdb" "$cluster_id" "$cluster_arn" "$meta" "{}"
done

# ============================================================
# 10. S3 BUCKETS
# ============================================================
echo "[10/13] Discovering S3 buckets..."
S3_BUCKETS=$(aws s3api list-buckets --query 'Buckets[*].Name' --output json 2>/dev/null || echo "[]")
S3_COUNT=$(echo "$S3_BUCKETS" | jq 'length')
echo "  Found $S3_COUNT S3 buckets"

echo "$S3_BUCKETS" | jq -r '.[]' | while read -r bucket; do
  # Check if bucket is in our region
  bucket_region=$(aws s3api get-bucket-location --bucket "$bucket" --query 'LocationConstraint' --output text 2>/dev/null || echo "None")
  [ "$bucket_region" = "None" ] && bucket_region="us-east-1"
  [ "$bucket_region" = "null" ] && bucket_region="us-east-1"
  
  if [ "$bucket_region" = "$REGION" ] || [ "$REGION" = "us-east-1" -a "$bucket_region" = "None" ]; then
    versioning=$(aws s3api get-bucket-versioning --bucket "$bucket" --query 'Status' --output text 2>/dev/null || echo "Disabled")
    [ "$versioning" = "None" ] && versioning="Disabled"
    
    node_id="s3-${bucket}"
    meta=$(jq -n --arg ver "$versioning" '{versioning:($ver == "Enabled")}')
    
    tags_raw=$(aws s3api get-bucket-tagging --bucket "$bucket" --query 'TagSet' --output json 2>/dev/null || echo "[]")
    tags_json=$(get_tags_json "$tags_raw")
    
    add_node "$node_id" "s3" "$bucket" "arn:aws:s3:::${bucket}" "$meta" "$tags_json"
    
    # Check for event notifications (S3 -> Lambda, SQS, SNS)
    notifications=$(aws s3api get-bucket-notification-configuration --bucket "$bucket" --output json 2>/dev/null || echo "{}")
    
    echo "$notifications" | jq -r '.LambdaFunctionConfigurations[]?.LambdaFunctionArn // ""' 2>/dev/null | while read -r lambda_arn; do
      if [ -n "$lambda_arn" ]; then
        lambda_name=$(echo "$lambda_arn" | awk -F: '{print $NF}')
        add_edge "$node_id" "lambda-${lambda_name}" "triggers" 1.0 '["s3_notification"]'
      fi
    done
    
    echo "$notifications" | jq -r '.QueueConfigurations[]?.QueueArn // ""' 2>/dev/null | while read -r sqs_arn; do
      if [ -n "$sqs_arn" ]; then
        queue_name=$(echo "$sqs_arn" | awk -F: '{print $NF}')
        add_edge "$node_id" "sqs-${queue_name}" "publishes" 1.0 '["s3_notification"]'
      fi
    done
  fi
done

# ============================================================
# 11. SQS QUEUES
# ============================================================
echo "[11/13] Discovering SQS queues..."
SQS_URLS=$(aws sqs list-queues --region "$REGION" --query 'QueueUrls[*]' --output json 2>/dev/null || echo "[]")
SQS_COUNT=$(echo "$SQS_URLS" | jq 'length')
echo "  Found $SQS_COUNT SQS queues"

echo "$SQS_URLS" | jq -r '.[]' | while read -r queue_url; do
  attrs=$(aws sqs get-queue-attributes --queue-url "$queue_url" --attribute-names All --region "$REGION" --output json 2>/dev/null || echo '{"Attributes":{}}')
  queue_arn=$(echo "$attrs" | jq -r '.Attributes.QueueArn // ""')
  queue_name=$(echo "$queue_arn" | awk -F: '{print $NF}')
  queue_type="Standard"
  [[ "$queue_name" == *".fifo" ]] && queue_type="FIFO"
  retention=$(echo "$attrs" | jq -r '.Attributes.MessageRetentionPeriod // "345600"')
  dlq_arn=$(echo "$attrs" | jq -r '.Attributes.RedrivePolicy // ""' | jq -r '.deadLetterTargetArn // ""' 2>/dev/null || echo "")
  
  node_id="sqs-${queue_name}"
  retention_days=$((retention / 86400))
  meta=$(jq -n --arg type "$queue_type" --arg ret "${retention_days} days" '{type:$type, retention:$ret}')
  
  tags_raw=$(aws sqs list-queue-tags --queue-url "$queue_url" --region "$REGION" --query 'Tags' --output json 2>/dev/null || echo "{}")
  tags_json=$(echo "$tags_raw" | jq -c '.' 2>/dev/null || echo "{}")
  
  add_node "$node_id" "sqs" "$queue_name" "$queue_arn" "$meta" "$tags_json"
  
  # DLQ edge
  if [ -n "$dlq_arn" ] && [ "$dlq_arn" != "" ]; then
    dlq_name=$(echo "$dlq_arn" | awk -F: '{print $NF}')
    add_edge "$node_id" "sqs-${dlq_name}" "publishes" 1.0 '["dlq_config"]'
  fi
done

# ============================================================
# 12. SNS TOPICS
# ============================================================
echo "[12/13] Discovering SNS topics..."
SNS_TOPICS=$(aws sns list-topics --region "$REGION" --query 'Topics[*].TopicArn' --output json 2>/dev/null || echo "[]")
SNS_COUNT=$(echo "$SNS_TOPICS" | jq 'length')
echo "  Found $SNS_COUNT SNS topics"

echo "$SNS_TOPICS" | jq -r '.[]' | while read -r topic_arn; do
  topic_name=$(echo "$topic_arn" | awk -F: '{print $NF}')
  
  subs=$(aws sns list-subscriptions-by-topic --topic-arn "$topic_arn" --region "$REGION" --query 'Subscriptions[*]' --output json 2>/dev/null || echo "[]")
  sub_count=$(echo "$subs" | jq 'length')
  
  node_id="sns-${topic_name}"
  meta=$(jq -n --argjson subs "$sub_count" '{subscriptions:$subs}')
  
  tags_raw=$(aws sns list-tags-for-resource --resource-arn "$topic_arn" --region "$REGION" --query 'Tags' --output json 2>/dev/null || echo "[]")
  tags_json=$(get_tags_json "$tags_raw")
  
  add_node "$node_id" "sns" "$topic_name" "$topic_arn" "$meta" "$tags_json"
  
  # Subscription edges
  echo "$subs" | jq -c '.[]' | while read -r sub; do
    protocol=$(echo "$sub" | jq -r '.Protocol')
    endpoint=$(echo "$sub" | jq -r '.Endpoint // ""')
    
    case "$protocol" in
      "lambda")
        lambda_name=$(echo "$endpoint" | awk -F: '{print $NF}')
        add_edge "$node_id" "lambda-${lambda_name}" "triggers" 1.0 '["sns_subscription"]'
        ;;
      "sqs")
        queue_name=$(echo "$endpoint" | awk -F: '{print $NF}')
        add_edge "$node_id" "sqs-${queue_name}" "publishes" 1.0 '["sns_subscription"]'
        ;;
    esac
  done
done

# ============================================================
# 13. EVENTBRIDGE RULES
# ============================================================
echo "[13/13] Discovering EventBridge rules..."

# Default bus
EB_RULES=$(aws events list-rules --region "$REGION" --query 'Rules[*]' --output json 2>/dev/null || echo "[]")

# Custom buses
EB_BUSES=$(aws events list-event-buses --region "$REGION" --query 'EventBuses[*]' --output json 2>/dev/null || echo "[]")
EB_COUNT=$(echo "$EB_BUSES" | jq 'length')
echo "  Found $EB_COUNT EventBridge buses"

echo "$EB_BUSES" | jq -c '.[]' | while read -r bus; do
  bus_name=$(echo "$bus" | jq -r '.Name')
  bus_arn=$(echo "$bus" | jq -r '.Arn')
  
  rules=$(aws events list-rules --event-bus-name "$bus_name" --region "$REGION" --query 'Rules[*]' --output json 2>/dev/null || echo "[]")
  rule_count=$(echo "$rules" | jq 'length')
  
  if [ "$bus_name" != "default" ]; then
    node_id="eb-${bus_name}"
    meta=$(jq -n --argjson rules "$rule_count" '{rules:$rules}')
    add_node "$node_id" "eventbridge" "$bus_name" "$bus_arn" "$meta" "{}"
    
    # Get targets for each rule
    echo "$rules" | jq -r '.[].Name' | while read -r rule_name; do
      targets=$(aws events list-targets-by-rule --rule "$rule_name" --event-bus-name "$bus_name" --region "$REGION" --query 'Targets[*]' --output json 2>/dev/null || echo "[]")
      echo "$targets" | jq -c '.[]' | while read -r target; do
        target_arn=$(echo "$target" | jq -r '.Arn')
        if [[ "$target_arn" == *":lambda:"* ]]; then
          lambda_name=$(echo "$target_arn" | awk -F: '{print $NF}')
          add_edge "$node_id" "lambda-${lambda_name}" "triggers" 0.95 '["eventbridge_rule"]'
        elif [[ "$target_arn" == *":sqs:"* ]]; then
          queue_name=$(echo "$target_arn" | awk -F: '{print $NF}')
          add_edge "$node_id" "sqs-${queue_name}" "publishes" 0.95 '["eventbridge_rule"]'
        elif [[ "$target_arn" == *":states:"* ]]; then
          sfn_name=$(echo "$target_arn" | awk -F: '{print $NF}')
          add_edge "$node_id" "sfn-${sfn_name}" "triggers" 0.95 '["eventbridge_rule"]'
        fi
      done
    done
  fi
done

# ============================================================
# ASSEMBLE FINAL OUTPUT
# ============================================================
echo ""
echo "Assembling graph..."

FINAL_NODES=$(cat "$NODES_FILE")
FINAL_EDGES=$(cat "$EDGES_FILE")
NODE_COUNT=$(echo "$FINAL_NODES" | jq 'length')
EDGE_COUNT=$(echo "$FINAL_EDGES" | jq 'length')

jq -n \
  --argjson nodes "$FINAL_NODES" \
  --argjson edges "$FINAL_EDGES" \
  --arg account "$ACCOUNT_ID" \
  --arg region "$REGION" \
  --arg timestamp "$TIMESTAMP" \
  '{
    metadata: {
      account_id: $account,
      region: $region,
      discovered_at: $timestamp
    },
    nodes: $nodes,
    edges: $edges
  }' > "$OUTPUT"

# Cleanup
rm -f "$NODES_FILE" "$EDGES_FILE"

echo ""
echo "============================================="
echo "  Discovery Complete!"
echo "  Nodes:  $NODE_COUNT"
echo "  Edges:  $EDGE_COUNT"
echo "  Output: $OUTPUT"
echo "============================================="
echo ""
echo "Load this file into the AWS Infra Graph Dashboard"
echo "using the 'Load discovery JSON' button."
