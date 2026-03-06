/**
 * AWS Infrastructure Discovery Script
 *
 * Uses AWS SDK v3 to discover resources and map relationships.
 * Uses your local AWS CLI credentials automatically.
 *
 * Usage:
 *   npm run discover
 *   npm run discover -- --region sa-east-1
 *   node scripts/discover-aws.mjs --region us-east-1
 *
 * Output: public/discovery-output.json (auto-loaded by dashboard)
 */

import { writeFileSync, mkdirSync, readFileSync, copyFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// AWS SDK v3 clients
import { LambdaClient, ListFunctionsCommand, ListTagsCommand, ListEventSourceMappingsCommand } from '@aws-sdk/client-lambda';
import { APIGatewayClient, GetRestApisCommand, GetResourcesCommand, GetIntegrationCommand } from '@aws-sdk/client-api-gateway';
import { ApiGatewayV2Client, GetApisCommand, GetIntegrationsCommand } from '@aws-sdk/client-apigatewayv2';
import { SFNClient, ListStateMachinesCommand, DescribeStateMachineCommand, ListTagsForResourceCommand as SFNListTags } from '@aws-sdk/client-sfn';
import { EC2Client, DescribeInstancesCommand } from '@aws-sdk/client-ec2';
import { ECSClient, ListClustersCommand, DescribeClustersCommand, ListServicesCommand, DescribeServicesCommand, DescribeTaskDefinitionCommand } from '@aws-sdk/client-ecs';
import { EKSClient, ListClustersCommand as EKSListClusters, DescribeClusterCommand } from '@aws-sdk/client-eks';
import { RDSClient, DescribeDBInstancesCommand, ListTagsForResourceCommand as RDSListTags } from '@aws-sdk/client-rds';
import { DynamoDBClient, ListTablesCommand, DescribeTableCommand, ListTagsOfResourceCommand } from '@aws-sdk/client-dynamodb';
import { DocDBClient, DescribeDBClustersCommand as DocDBDescribeClusters } from '@aws-sdk/client-docdb';
import { S3Client, ListBucketsCommand, GetBucketLocationCommand, GetBucketTaggingCommand, GetBucketNotificationConfigurationCommand, GetBucketVersioningCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { SQSClient, ListQueuesCommand, GetQueueAttributesCommand, ListQueueTagsCommand } from '@aws-sdk/client-sqs';
import { SNSClient, ListTopicsCommand, ListSubscriptionsByTopicCommand, ListTagsForResourceCommand as SNSListTags } from '@aws-sdk/client-sns';
import { EventBridgeClient, ListEventBusesCommand, ListRulesCommand, ListTargetsByRuleCommand } from '@aws-sdk/client-eventbridge';
import { ElastiCacheClient, DescribeCacheClustersCommand } from '@aws-sdk/client-elasticache';
import { ElasticLoadBalancingV2Client, DescribeLoadBalancersCommand, DescribeTargetGroupsCommand } from '@aws-sdk/client-elastic-load-balancing-v2';
import { CloudFrontClient, ListDistributionsCommand, ListTagsForResourceCommand } from '@aws-sdk/client-cloudfront';
import { SecretsManagerClient, ListSecretsCommand } from '@aws-sdk/client-secrets-manager';
import { SSMClient, GetParametersByPathCommand, DescribeParametersCommand, GetParametersCommand, ListTagsForResourceCommand as SSMListTags } from '@aws-sdk/client-ssm';
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ─── Config ───────────────────────────────────────────────
const args = process.argv.slice(2);
const regionIdx = args.indexOf('--region');
const REGION = regionIdx !== -1 ? args[regionIdx + 1] : (process.env.AWS_DEFAULT_REGION || 'us-east-1');
const clientConfig = { region: REGION };

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OUTPUT_PATH = join(__dirname, '..', 'public', 'discovery-output.json');

// ─── State ────────────────────────────────────────────────
const nodes = [];
const edges = [];
const nodeIds = new Set();
const errors = [];

function addNode(id, service, name, arn, metadata = {}, tags = {}) {
  if (nodeIds.has(id)) return;
  nodeIds.add(id);
  nodes.push({ id, service, name, arn, region: REGION, metadata, tags, discovery_source: ['aws-sdk'] });
}

function addEdge(source, target, relationType, confidence = 0.9, evidence = ['aws-sdk']) {
  if (!nodeIds.has(source) || !nodeIds.has(target)) return;
  // Avoid duplicates
  const key = `${source}->${target}:${relationType}`;
  if (edges.find(e => `${e.source}->${e.target}:${e.relation_type}` === key)) return;
  edges.push({ source, target, relation_type: relationType, confidence, evidence });
}

function tagsArrayToObj(tagsArray) {
  if (!tagsArray || !Array.isArray(tagsArray)) return {};
  const obj = {};
  for (const t of tagsArray) {
    const key = t.Key || t.key;
    const val = t.Value || t.value;
    if (key) obj[key] = val || '';
  }
  return obj;
}

async function safe(fn, label) {
  try {
    return await fn();
  } catch (err) {
    errors.push(`[${label}] ${err.message || err}`);
    return null;
  }
}

function log(step, total, msg) {
  console.log(`  [${step}/${total}] ${msg}`);
}

const TOTAL_STEPS = 17;

// ─── Discovery Functions ──────────────────────────────────

async function discoverLambda() {
  log(1, TOTAL_STEPS, 'Discovering Lambda functions...');
  const client = new LambdaClient(clientConfig);
  const functions = [];
  let marker;

  do {
    const res = await client.send(new ListFunctionsCommand({ Marker: marker, MaxItems: 50 }));
    functions.push(...(res.Functions || []));
    marker = res.NextMarker;
  } while (marker);

  console.log(`       Found ${functions.length} Lambda functions`);

  for (const fn of functions) {
    const id = `lambda-${fn.FunctionName}`;
    const meta = {
      runtime: fn.Runtime || 'container',
      memory: fn.MemorySize,
      timeout: fn.Timeout,
      codeSize: `${Math.round((fn.CodeSize || 0) / 1024)}KB`,
      handler: fn.Handler || 'N/A',
    };

    // VPC
    if (fn.VpcConfig?.VpcId) {
      meta.vpc = fn.VpcConfig.VpcId;
    }

    // Tags
    let tags = {};
    await safe(async () => {
      const res = await client.send(new ListTagsCommand({ Resource: fn.FunctionArn }));
      tags = res.Tags || {};
      await sleep(20); // Small throttle
    }, `lambda-tags:${fn.FunctionName}`);

    addNode(id, 'lambda', fn.FunctionName, fn.FunctionArn, meta, tags);

    // Event source mappings
    await safe(async () => {
      const res = await client.send(new ListEventSourceMappingsCommand({ FunctionName: fn.FunctionName }));
      for (const mapping of (res.EventSourceMappings || [])) {
        const arn = mapping.EventSourceArn || '';
        if (arn.includes(':sqs:')) {
          const queueName = arn.split(':').pop();
          addEdge(`sqs-${queueName}`, id, 'triggers', 1.0, ['event_source_mapping']);
        } else if (arn.includes(':dynamodb:')) {
          const parts = arn.split('/');
          const tableName = parts[1];
          addEdge(`ddb-${tableName}`, id, 'triggers', 1.0, ['dynamodb_stream']);
        } else if (arn.includes(':kinesis:')) {
          // Future: Kinesis support
        }
      }
    }, `lambda-esm:${fn.FunctionName}`);

    // Analyze env vars for service references
    const envVars = fn.Environment?.Variables || {};
    for (const [key, value] of Object.entries(envVars)) {
      const k = key.toUpperCase();
      const v = (value || '').toLowerCase();
      if (k.includes('TABLE') || k.includes('DYNAMODB')) {
        // Will try to match DynamoDB tables later
      }
      if (v.includes('.rds.') || v.includes('postgres') || v.includes('mysql')) {
        meta._hints_rds = true;
      }
      if (v.includes('.cache.') || k.includes('REDIS') || k.includes('CACHE')) {
        meta._hints_cache = true;
      }
      if (k.includes('BUCKET') || k.includes('S3')) {
        meta._hints_s3 = true;
      }
      if (v.includes('arn:aws:secretsmanager') || k.includes('SECRET_ID') || k.includes('SECRET_NAME')) {
        meta._hints_secrets = true;
        meta._secret_hint = (value || '').split(':').pop();
      }
      if (v.includes('mongodb://') || v.includes('.docdb.') || v.includes('documentdb')) {
        meta._hints_docdb = true;
      }
      if (v.includes('.ecs.') || v.includes('.cluster.local')) {
        meta._hints_ecs = true;
        meta._ecs_service_hint = (value || '');
      }
      if (v.includes('/ssm/parameter/') || k.includes('PARAM_NAME') || k.includes('CONFIG_PATH')) {
        meta._hints_ssm = true;
        meta._ssm_hint = (value || '');
      }
    }
  }
}

async function discoverApiGatewayREST() {
  log(2, TOTAL_STEPS, 'Discovering API Gateway REST APIs...');
  const client = new APIGatewayClient(clientConfig);
  const apis = [];
  let position;

  do {
    const res = await client.send(new GetRestApisCommand({ position, limit: 100 }));
    apis.push(...(res.items || []));
    position = res.position;
  } while (position);

  console.log(`       Found ${apis.length} REST APIs`);

  for (const api of apis) {
    const id = `apigw-${api.id}`;
    const types = api.endpointConfiguration?.types || [];
    addNode(id, 'apigateway', api.name, `arn:aws:apigateway:${REGION}::/restapis/${api.id}`, {
      type: types[0] || 'REGIONAL',
      api_id: api.id,
    }, api.tags || {});

    // Get resources and integrations
    const integrationsList = [];
    await safe(async () => {
      let resPosition;
      do {
        const resResult = await client.send(new GetResourcesCommand({
          restApiId: api.id, position: resPosition, limit: 100,
        }));
        for (const resource of (resResult.items || [])) {
          const methods = Object.keys(resource.resourceMethods || {});
          for (const method of methods) {
            if (method === 'OPTIONS') continue;
            await safe(async () => {
              const int = await client.send(new GetIntegrationCommand({
                restApiId: api.id, resourceId: resource.id, httpMethod: method,
              }));
              if (int.uri) {
                integrationsList.push({ resource: resource.path, method, uri: int.uri, type: int.type });
                if (int.uri.includes('lambda')) {
                  const match = int.uri.match(/function:([^/|]+)/); // Improved regex for lambda name
                  if (match) {
                    addEdge(id, `lambda-${match[1]}`, 'triggers', 1.0, ['api_integration']);
                  }
                }
              }
            }, `apigw-int:${api.id}:${resource.id}:${method}`);
          }
        }
        resPosition = resResult.position;
      } while (resPosition);
    }, `apigw-resources:${api.id}`);

    // Update node with integrations
    const node = nodes.find(n => n.id === id);
    if (node) node.metadata.integrations = integrationsList;
  }
}

async function discoverApiGatewayHTTP() {
  log(3, TOTAL_STEPS, 'Discovering API Gateway HTTP APIs...');
  const client = new ApiGatewayV2Client(clientConfig);

  const res = await safe(async () => client.send(new GetApisCommand({})), 'apigw-v2');
  if (!res) return;

  const apis = res.Items || [];
  console.log(`       Found ${apis.length} HTTP APIs`);

  for (const api of (apis.Items || [])) {
    const id = `apigw-${api.ApiId}`;
    addNode(id, 'apigateway', api.Name, `arn:aws:apigateway:${REGION}::/apis/${api.ApiId}`, {
      protocol: api.ProtocolType,
      endpoint: api.ApiEndpoint,
      api_id: api.ApiId,
    }, api.Tags || {});

    // Get integrations for HTTP API
    const integrationsList = [];
    await safe(async () => {
      const ints = await client.send(new GetIntegrationsCommand({ ApiId: api.ApiId }));
      for (const int of (ints.Items || [])) {
        if (int.IntegrationUri) {
          integrationsList.push({ uri: int.IntegrationUri, type: int.IntegrationType });
          if (int.IntegrationUri.includes('lambda')) {
            const match = int.IntegrationUri.match(/function:([^/|]+)/);
            if (match) {
              addEdge(id, `lambda-${match[1]}`, 'triggers', 1.0, ['api_v2_integration']);
            }
          }
        }
      }
    }, `apigw-v2-ints:${api.ApiId}`);

    const node = nodes.find(n => n.id === id);
    if (node) node.metadata.integrations = integrationsList;
  }
}

async function discoverStepFunctions() {
  log(4, TOTAL_STEPS, 'Discovering Step Functions...');
  const client = new SFNClient(clientConfig);
  const machines = [];
  let nextToken;

  do {
    const res = await client.send(new ListStateMachinesCommand({ nextToken, maxResults: 100 }));
    machines.push(...(res.stateMachines || []));
    nextToken = res.nextToken;
  } while (nextToken);

  console.log(`       Found ${machines.length} state machines`);

  for (const sm of machines) {
    const id = `sfn-${sm.name}`;
    let meta = { type: sm.type };
    let tags = {};

    // Register node FIRST so addEdge can find it
    addNode(id, 'stepfunctions', sm.name, sm.stateMachineArn, meta, tags);

    await safe(async () => {
      const desc = await client.send(new DescribeStateMachineCommand({ stateMachineArn: sm.stateMachineArn }));
      const definition = desc.definition ? JSON.parse(desc.definition) : {};
      meta.states = Object.keys(definition.States || {}).length;

      // Deep scan definition for ARNs and service integrations
      const defStr = desc.definition || '';

      // Generic ARN matcher for common services
      const arnRegex = /arn:aws:[a-z0-9-]+:[a-z0-9-]*:[0-9]*:[^" ]+/g;
      const matches = defStr.match(arnRegex) || [];

      for (const arn of matches) {
        if (arn.includes(':lambda:')) {
          const name = arn.split(':function:')[1]?.split(':')[0] || arn.split(':').pop();
          addEdge(id, `lambda-${name}`, 'triggers', 1.0, ['state_machine_definition']);
        } else if (arn.includes(':sqs:')) {
          const name = arn.split(':').pop();
          addEdge(id, `sqs-${name}`, 'publishes', 0.95, ['state_machine_definition']);
        } else if (arn.includes(':dynamodb:')) {
          const name = arn.split(':table/')[1]?.split('/')[0] || arn.split(':').pop();
          addEdge(id, `ddb-${name}`, 'consumes', 0.9, ['state_machine_definition']);
        } else if (arn.includes(':states:')) {
          const name = arn.split(':stateMachine:')[1]?.split(':')[0] || arn.split(':').pop();
          addEdge(id, `sfn-${name}`, 'triggers', 1.0, ['state_machine_definition']);
        } else if (arn.includes(':sns:')) {
          const name = arn.split(':').pop();
          addEdge(id, `sns-${name}`, 'publishes', 0.9, ['state_machine_definition']);
        }
      }
    }, `sfn-desc:${sm.name}`);

    await safe(async () => {
      const res = await client.send(new SFNListTags({ resourceArn: sm.stateMachineArn }));
      const smTags = tagsArrayToObj(res.tags);
      // Update tags on existing node
      const node = nodes.find(n => n.id === id);
      if (node) node.tags = smTags;
      await sleep(50); // Throttling for Step Functions
    }, `sfn-tags:${sm.name}`);
  }
}

async function discoverEC2() {
  log(5, TOTAL_STEPS, 'Discovering EC2 instances...');
  const client = new EC2Client(clientConfig);
  const instances = [];
  let nextToken;

  do {
    const res = await client.send(new DescribeInstancesCommand({ NextToken: nextToken }));
    for (const reservation of (res.Reservations || [])) {
      instances.push(...(reservation.Instances || []));
    }
    nextToken = res.NextToken;
  } while (nextToken);

  console.log(`       Found ${instances.length} EC2 instances`);

  for (const inst of instances) {
    const nameTag = (inst.Tags || []).find(t => t.Key === 'Name');
    const name = nameTag?.Value || inst.InstanceId;
    const id = `ec2-${inst.InstanceId}`;
    const tags = tagsArrayToObj(inst.Tags);

    addNode(id, 'ec2', name, `arn:aws:ec2:${REGION}:*:instance/${inst.InstanceId}`, {
      instance_type: inst.InstanceType,
      state: inst.State?.Name,
      vpc: inst.VpcId || 'none',
      platform: inst.PlatformDetails || 'linux',
    }, tags);
  }
}

async function discoverECS() {
  log(6, TOTAL_STEPS, 'Discovering ECS clusters...');
  const client = new ECSClient(clientConfig);
  const clusterArns = [];
  let nextToken;

  do {
    const res = await client.send(new ListClustersCommand({ nextToken }));
    clusterArns.push(...(res.clusterArns || []));
    nextToken = res.nextToken;
  } while (nextToken);

  console.log(`       Found ${clusterArns.length} ECS clusters`);

  if (clusterArns.length === 0) return;

  // Describe in batches of 100
  for (let i = 0; i < clusterArns.length; i += 100) {
    const batch = clusterArns.slice(i, i + 100);
    const res = await client.send(new DescribeClustersCommand({ clusters: batch, include: ['TAGS'] }));

    for (const cluster of (res.clusters || [])) {
      const name = cluster.clusterName;
      const id = `ecs-${name}`;
      const tags = tagsArrayToObj(cluster.tags);

      addNode(id, 'ecs', name, cluster.clusterArn, {
        services: cluster.activeServicesCount || 0,
        tasks_running: cluster.runningTasksCount || 0,
        status: cluster.status,
      }, tags);

      // Discover individual services
      await safe(async () => {
        let svcToken;
        const serviceArns = [];
        do {
          const svcRes = await client.send(new ListServicesCommand({ cluster: cluster.clusterArn, nextToken: svcToken, maxResults: 10 }));
          serviceArns.push(...(svcRes.serviceArns || []));
          svcToken = svcRes.nextToken;
        } while (svcToken && serviceArns.length < 50); // Up to 50 services per cluster

        if (serviceArns.length > 0) {
          // Describe services in batches of 10
          for (let sIdx = 0; sIdx < serviceArns.length; sIdx += 10) {
            const svcBatch = serviceArns.slice(sIdx, sIdx + 10);
            const svcDesc = await client.send(new DescribeServicesCommand({ cluster: cluster.clusterArn, services: svcBatch }));

            for (const svc of (svcDesc.services || [])) {
              const svcName = svc.serviceName;
              const svcId = `ecs-service-${name}-${svcName}`;

              addNode(svcId, 'ecs-service', svcName, svc.serviceArn, {
                cluster: name,
                status: svc.status,
                running_tasks: svc.runningCount,
                desired_tasks: svc.desiredCount,
                launch_type: svc.launchType,
                _target_groups: (svc.loadBalancers || []).map(lb => lb.targetGroupArn).filter(Boolean),
              });

              // addEdge(id, svcId, 'contains', 1.0, ['ecs_hierarchy']); // Removed per user request to flatten graph

              if (svc.taskDefinition) {
                await safe(async () => {
                  const td = await client.send(new DescribeTaskDefinitionCommand({ taskDefinition: svc.taskDefinition }));
                  const containers = td.taskDefinition?.containerDefinitions || [];
                  const svcNode = nodes.find(n => n.id === svcId);
                  if (!svcNode) return;

                  for (const container of containers) {
                    for (const env of (container.environment || [])) {
                      const key = (env.name || '').toUpperCase();
                      const val = (env.value || '').toLowerCase();

                      if (val.includes('.rds.') || val.includes('postgres') || val.includes('mysql') || key.includes('DB_HOST')) {
                        svcNode.metadata._hints_rds = true;
                        if (val.includes('rds.amazonaws.com')) svcNode.metadata._rds_endpoint = val;
                      }
                      if (val.includes('.sqs.') || val.includes('queue') || key.includes('QUEUE_URL')) {
                        svcNode.metadata._hints_sqs = true;
                      }
                      if (val.includes('.cache.') || key.includes('REDIS') || key.includes('CACHE')) {
                        svcNode.metadata._hints_cache = true;
                      }
                      if (val.includes('arn:aws:secretsmanager') || key.includes('SECRET_ID')) {
                        svcNode.metadata._hints_secrets = true;
                        svcNode.metadata._secret_hint = (env.value || '').split(':').pop();
                      }
                      if (val.includes('mongodb://') || val.includes('.docdb.')) {
                        svcNode.metadata._hints_docdb = true;
                      }
                      if (val.includes('/ssm/parameter/') || key.includes('PARAM_')) {
                        svcNode.metadata._hints_ssm = true;
                        svcNode.metadata._ssm_hint = (env.value || '');
                      }
                    }
                  }
                }, `ecs-td:${svcName}`);
              }
            }
          }
        }
      }, `ecs-services:${name}`);
    }
  }
}

async function discoverELB() {
  log(7, TOTAL_STEPS, 'Discovering Load Balancers...');
  const client = new ElasticLoadBalancingV2Client(clientConfig);

  await safe(async () => {
    const lbRes = await client.send(new DescribeLoadBalancersCommand({}));
    const lbs = lbRes.LoadBalancers || [];
    console.log(`       Found ${lbs.length} load balancers`);

    for (const lb of lbs) {
      const id = `alb-${lb.LoadBalancerName}`;
      addNode(id, 'alb', lb.LoadBalancerName, lb.LoadBalancerArn, {
        dns_name: lb.DNSName,
        type: lb.Type,
        scheme: lb.Scheme,
        vpc: lb.VpcId,
      });
    }

    const tgRes = await client.send(new DescribeTargetGroupsCommand({}));
    const tgs = tgRes.TargetGroups || [];
    console.log(`       Found ${tgs.length} target groups`);
    for (const tg of tgs) {
      const tgId = `tg-${tg.TargetGroupName}`;
      addNode(tgId, 'targetgroup', tg.TargetGroupName, tg.TargetGroupArn, {
        protocol: tg.Protocol,
        port: tg.Port,
        vpc: tg.VpcId,
        target_type: tg.TargetType,
        load_balancer_arns: tg.LoadBalancerArns || [],
      });
      for (const lbArn of (tg.LoadBalancerArns || [])) {
        const lbName = lbArn.split('/').slice(-2, -1)[0];
        addEdge(`alb-${lbName}`, tgId, 'forwards', 1.0, ['elb_tg_association']);
      }
    }
  }, 'elb');
}

async function discoverEKS() {
  log(8, TOTAL_STEPS, 'Discovering EKS clusters...');
  const client = new EKSClient(clientConfig);

  const res = await safe(async () => client.send(new EKSListClusters({})), 'eks-list');
  if (!res) return;

  const clusterNames = res.clusters || [];
  console.log(`       Found ${clusterNames.length} EKS clusters`);

  for (const name of clusterNames) {
    await safe(async () => {
      const desc = await client.send(new DescribeClusterCommand({ name }));
      const cluster = desc.cluster;
      addNode(`eks-${name}`, 'eks', name, cluster.arn, {
        version: cluster.version,
        status: cluster.status,
        platform: cluster.platformVersion,
      }, cluster.tags || {});
    }, `eks-desc:${name}`);
  }
}

async function discoverRDS() {
  log(9, TOTAL_STEPS, 'Discovering RDS instances...');
  const client = new RDSClient(clientConfig);
  const instances = [];
  let marker;

  do {
    const res = await client.send(new DescribeDBInstancesCommand({ Marker: marker, MaxRecords: 100 }));
    instances.push(...(res.DBInstances || []));
    marker = res.Marker;
  } while (marker);

  console.log(`       Found ${instances.length} RDS instances`);

  for (const db of instances) {
    const id = `rds-${db.DBInstanceIdentifier}`;
    let tags = {};

    await safe(async () => {
      const res = await client.send(new RDSListTags({ ResourceName: db.DBInstanceArn }));
      tags = tagsArrayToObj(res.TagList);
    }, `rds-tags:${db.DBInstanceIdentifier}`);

    addNode(id, 'rds', db.DBInstanceIdentifier, db.DBInstanceArn, {
      engine: db.Engine,
      version: db.EngineVersion,
      instance_class: db.DBInstanceClass,
      multi_az: db.MultiAZ,
      storage: `${db.AllocatedStorage}GB`,
      status: db.DBInstanceStatus,
    }, tags);

    // Infer edges: any Lambda with RDS hints → this RDS
    for (const node of nodes) {
      if (node.service === 'lambda' && node.metadata._hints_rds) {
        addEdge(node.id, id, 'consumes', 0.5, ['env_var_hint']);
      }
    }
  }
}

async function discoverDynamoDB() {
  log(10, TOTAL_STEPS, 'Discovering DynamoDB tables...');
  const client = new DynamoDBClient(clientConfig);
  const tableNames = [];
  let lastKey;

  do {
    const res = await client.send(new ListTablesCommand({ ExclusiveStartTableName: lastKey, Limit: 100 }));
    tableNames.push(...(res.TableNames || []));
    lastKey = res.LastEvaluatedTableName;
  } while (lastKey);

  console.log(`       Found ${tableNames.length} DynamoDB tables`);

  for (const tableName of tableNames) {
    await safe(async () => {
      const desc = await client.send(new DescribeTableCommand({ TableName: tableName }));
      const table = desc.Table;
      const id = `ddb-${tableName}`;

      let tags = {};
      await safe(async () => {
        const res = await client.send(new ListTagsOfResourceCommand({ ResourceArn: table.TableArn }));
        tags = tagsArrayToObj(res.Tags);
      }, `ddb-tags:${tableName}`);

      addNode(id, 'dynamodb', tableName, table.TableArn, {
        billing_mode: table.BillingModeSummary?.BillingMode || 'PROVISIONED',
        items: table.ItemCount || 0,
        gsi_count: (table.GlobalSecondaryIndexes || []).length,
        streams: !!table.StreamSpecification?.StreamEnabled,
        size: `${Math.round((table.TableSizeBytes || 0) / (1024 * 1024))}MB`,
        status: table.TableStatus,
      }, tags);
    }, `ddb-desc:${tableName}`);
  }
}

async function discoverDocumentDB() {
  log(11, TOTAL_STEPS, 'Discovering DocumentDB clusters...');
  const client = new DocDBClient(clientConfig);

  const res = await safe(async () =>
    client.send(new DocDBDescribeClusters({
      Filters: [{ Name: 'engine', Values: ['docdb'] }],
    })), 'docdb-list');
  if (!res) return;

  const clusters = res.DBClusters || [];
  console.log(`       Found ${clusters.length} DocumentDB clusters`);

  for (const cluster of clusters) {
    addNode(`docdb-${cluster.DBClusterIdentifier}`, 'documentdb', cluster.DBClusterIdentifier, cluster.DBClusterArn, {
      engine_version: cluster.EngineVersion,
      instances: (cluster.DBClusterMembers || []).length,
      status: cluster.Status,
      storage_encrypted: cluster.StorageEncrypted,
    });
  }
}

async function discoverS3() {
  log(12, TOTAL_STEPS, 'Discovering S3 buckets...');
  const client = new S3Client(clientConfig);

  const res = await safe(async () => client.send(new ListBucketsCommand({})), 's3-list');
  if (!res) return;

  const buckets = res.Buckets || [];
  console.log(`       Found ${buckets.length} S3 buckets (filtering by region...)`);

  let count = 0;
  for (const bucket of buckets) {
    const locationRes = await safe(async () =>
      client.send(new GetBucketLocationCommand({ Bucket: bucket.Name })), `s3-loc:${bucket.Name}`);

    let bucketRegion = locationRes?.LocationConstraint || 'us-east-1';
    if (!bucketRegion || bucketRegion === '') bucketRegion = 'us-east-1';

    if (bucketRegion !== REGION) continue;
    count++;

    const id = `s3-${bucket.Name}`;
    let tags = {};
    let versioning = 'Disabled';
    let stats = { size: 0, count: 0, types: {}, samples: [] };

    await safe(async () => {
      const res = await client.send(new GetBucketTaggingCommand({ Bucket: bucket.Name }));
      tags = tagsArrayToObj(res.TagSet);
    }, `s3-tags:${bucket.Name}`);

    await safe(async () => {
      const res = await client.send(new GetBucketVersioningCommand({ Bucket: bucket.Name }));
      versioning = res.Status || 'Disabled';
    }, `s3-ver:${bucket.Name}`);

    // Sample objects
    await safe(async () => {
      const res = await client.send(new ListObjectsV2Command({ Bucket: bucket.Name, MaxKeys: 1000 }));
      const objects = res.Contents || [];
      stats.count = res.KeyCount || objects.length;
      stats.truncated = res.IsTruncated;

      for (const obj of objects) {
        stats.size += obj.Size || 0;
        const ext = obj.Key.split('.').pop() || 'none';
        if (ext.length < 5) {
          stats.types[ext] = (stats.types[ext] || 0) + 1;
        }
        if (stats.samples.length < 5) {
          stats.samples.push(obj.Key);
        }
      }

      // Top 3 types
      stats.top_types = Object.entries(stats.types)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([ext]) => ext)
        .join(', ');
    }, `s3-sample:${bucket.Name}`);

    addNode(id, 's3', bucket.Name, `arn:aws:s3:::${bucket.Name}`, {
      versioning: versioning === 'Enabled',
      created: bucket.CreationDate?.toISOString()?.split('T')[0],
      approx_size: `${Math.round(stats.size / 1024 / 1024)}MB`,
      approx_count: stats.truncated ? `${stats.count}+` : stats.count,
      content_types: stats.top_types || 'unknown',
      sample_keys: stats.samples.join(', '),
    }, tags);

    // Event notifications
    await safe(async () => {
      const notif = await client.send(new GetBucketNotificationConfigurationCommand({ Bucket: bucket.Name }));

      for (const cfg of (notif.LambdaFunctionConfigurations || [])) {
        if (cfg.LambdaFunctionArn) {
          const name = cfg.LambdaFunctionArn.split(':').pop();
          addEdge(id, `lambda-${name}`, 'triggers', 1.0, ['s3_notification']);
        }
      }
      for (const cfg of (notif.QueueConfigurations || [])) {
        if (cfg.QueueArn) {
          const name = cfg.QueueArn.split(':').pop();
          addEdge(id, `sqs-${name}`, 'publishes', 1.0, ['s3_notification']);
        }
      }
      for (const cfg of (notif.TopicConfigurations || [])) {
        if (cfg.TopicArn) {
          const name = cfg.TopicArn.split(':').pop();
          addEdge(id, `sns-${name}`, 'publishes', 1.0, ['s3_notification']);
        }
      }
    }, `s3-notif:${bucket.Name}`);
  }
  console.log(`       ${count} buckets in ${REGION}`);
}

async function discoverSQS() {
  log(13, TOTAL_STEPS, 'Discovering SQS queues...');
  const client = new SQSClient(clientConfig);
  const queueUrls = [];
  let nextToken;

  do {
    const res = await client.send(new ListQueuesCommand({ NextToken: nextToken, MaxResults: 100 }));
    queueUrls.push(...(res.QueueUrls || []));
    nextToken = res.NextToken;
  } while (nextToken);

  console.log(`       Found ${queueUrls.length} SQS queues`);

  for (const url of queueUrls) {
    await safe(async () => {
      const attrs = await client.send(new GetQueueAttributesCommand({
        QueueUrl: url, AttributeNames: ['All'],
      }));
      const a = attrs.Attributes || {};
      const queueArn = a.QueueArn || '';
      const queueName = queueArn.split(':').pop();
      const id = `sqs-${queueName}`;

      let tags = {};
      await safe(async () => {
        const res = await client.send(new ListQueueTagsCommand({ QueueUrl: url }));
        tags = res.Tags || {};
      }, `sqs-tags:${queueName}`);

      const retentionDays = Math.round((parseInt(a.MessageRetentionPeriod || '345600')) / 86400);

      addNode(id, 'sqs', queueName, queueArn, {
        type: queueName.endsWith('.fifo') ? 'FIFO' : 'Standard',
        retention: `${retentionDays} days`,
        messages_available: parseInt(a.ApproximateNumberOfMessages || '0'),
        messages_in_flight: parseInt(a.ApproximateNumberOfMessagesNotVisible || '0'),
      }, tags);

      // DLQ edge
      if (a.RedrivePolicy) {
        try {
          const rdp = JSON.parse(a.RedrivePolicy);
          if (rdp.deadLetterTargetArn) {
            const dlqName = rdp.deadLetterTargetArn.split(':').pop();
            addEdge(id, `sqs-${dlqName}`, 'publishes', 1.0, ['dlq_config']);
          }
        } catch { }
      }
    }, `sqs-attrs:${url}`);
  }
}

async function discoverSNS() {
  log(14, TOTAL_STEPS, 'Discovering SNS topics...');
  const client = new SNSClient(clientConfig);
  const topics = [];
  let nextToken;

  do {
    const res = await client.send(new ListTopicsCommand({ NextToken: nextToken }));
    topics.push(...(res.Topics || []));
    nextToken = res.NextToken;
  } while (nextToken);

  console.log(`       Found ${topics.length} SNS topics`);

  for (const topic of topics) {
    const topicArn = topic.TopicArn;
    const topicName = topicArn.split(':').pop();
    const id = `sns-${topicName}`;

    let tags = {};
    await safe(async () => {
      const res = await client.send(new SNSListTags({ ResourceArn: topicArn }));
      tags = tagsArrayToObj(res.Tags);
    }, `sns-tags:${topicName}`);

    // Subscriptions
    const subs = [];
    await safe(async () => {
      let subToken;
      do {
        const res = await client.send(new ListSubscriptionsByTopicCommand({ TopicArn: topicArn, NextToken: subToken }));
        subs.push(...(res.Subscriptions || []));
        subToken = res.NextToken;
      } while (subToken);
    }, `sns-subs:${topicName}`);

    addNode(id, 'sns', topicName, topicArn, {
      subscriptions: subs.length,
    }, tags);

    for (const sub of subs) {
      if (sub.Protocol === 'lambda' && sub.Endpoint) {
        const name = sub.Endpoint.split(':').pop();
        addEdge(id, `lambda-${name}`, 'triggers', 1.0, ['sns_subscription']);
      } else if (sub.Protocol === 'sqs' && sub.Endpoint) {
        const name = sub.Endpoint.split(':').pop();
        addEdge(id, `sqs-${name}`, 'publishes', 1.0, ['sns_subscription']);
      }
    }
  }
}

async function discoverEventBridge() {
  log(15, TOTAL_STEPS, 'Discovering EventBridge...');
  const client = new EventBridgeClient(clientConfig);

  const busRes = await safe(async () => client.send(new ListEventBusesCommand({})), 'eb-buses');
  if (!busRes) return;

  const buses = busRes.EventBuses || [];
  console.log(`       Found ${buses.length} EventBridge buses`);

  for (const bus of buses) {
    if (bus.Name === 'default') continue;

    const id = `eb-${bus.Name}`;

    // Get rules
    const rules = [];
    await safe(async () => {
      let nextToken;
      do {
        const res = await client.send(new ListRulesCommand({ EventBusName: bus.Name, NextToken: nextToken }));
        rules.push(...(res.Rules || []));
        nextToken = res.NextToken;
      } while (nextToken);
    }, `eb-rules:${bus.Name}`);

    addNode(id, 'eventbridge', bus.Name, bus.Arn, {
      rules: rules.length,
    });

    // Get targets per rule
    for (const rule of rules) {
      await safe(async () => {
        const targets = await client.send(new ListTargetsByRuleCommand({
          Rule: rule.Name, EventBusName: bus.Name,
        }));
        for (const target of (targets.Targets || [])) {
          const arn = target.Arn || '';
          if (arn.includes(':lambda:')) {
            const name = arn.split(':').pop();
            addEdge(id, `lambda-${name}`, 'triggers', 0.95, ['eventbridge_rule']);
          } else if (arn.includes(':sqs:')) {
            const name = arn.split(':').pop();
            addEdge(id, `sqs-${name}`, 'publishes', 0.95, ['eventbridge_rule']);
          } else if (arn.includes(':states:')) {
            const name = arn.split(':').pop();
            addEdge(id, `sfn-${name}`, 'triggers', 0.95, ['eventbridge_rule']);
          }
        }
      }, `eb-targets:${bus.Name}:${rule.Name}`);
    }
  }
}

async function discoverAdditional() {
  log(17, TOTAL_STEPS, 'Discovering ElastiCache, CloudFront, Secrets Manager...');

  // ElastiCache
  await safe(async () => {
    const client = new ElastiCacheClient(clientConfig);
    const res = await client.send(new DescribeCacheClustersCommand({ MaxRecords: 100 }));
    const clusters = res.CacheClusters || [];
    console.log(`       Found ${clusters.length} ElastiCache clusters`);
    for (const c of clusters) {
      addNode(`cache-${c.CacheClusterId}`, 'elasticache', c.CacheClusterId, c.ARN, {
        engine: c.Engine,
        version: c.EngineVersion,
        node_type: c.CacheNodeType,
        num_nodes: c.NumCacheNodes,
        status: c.CacheClusterStatus,
      });
    }
  }, 'elasticache');

  // CloudFront
  await safe(async () => {
    const client = new CloudFrontClient(clientConfig);
    const res = await client.send(new ListDistributionsCommand({ MaxItems: 100 }));
    const dists = res.DistributionList?.Items || [];
    console.log(`       Found ${dists.length} CloudFront distributions`);
    for (const d of dists) {
      const aliases = d.Aliases?.Items || [];
      const origins = (d.Origins?.Items || []).map(o => o.DomainName);
      const cfName = aliases.length > 0 ? aliases[0] : d.Id;

      let tags = {};
      await safe(async () => {
        const tagRes = await client.send(new ListTagsForResourceCommand({ Resource: d.ARN }));
        tags = tagsArrayToObj(tagRes.Tags?.Items || []);
      }, `cf-tags:${d.Id}`);

      addNode(`cf-${d.Id}`, 'cloudfront', cfName, d.ARN, {
        status: d.Status,
        enabled: d.Enabled,
        origins: origins.length,
        aliases: aliases.join(', ') || 'none',
        domain: d.DomainName,
        _origins_raw: origins,
      }, tags);
    }
  }, 'cloudfront');

  // Secrets Manager
  await safe(async () => {
    const client = new SecretsManagerClient(clientConfig);
    let nextToken;
    const secrets = [];
    do {
      const res = await client.send(new ListSecretsCommand({ NextToken: nextToken, MaxResults: 100 }));
      secrets.push(...(res.SecretList || []));
      nextToken = res.NextToken;
    } while (nextToken);
    console.log(`       Found ${secrets.length} secrets`);
    for (const s of secrets) {
      const safeName = s.Name.replace(/\//g, '-');
      addNode(`sm-${safeName}`, 'secretsmanager', s.Name, s.ARN, {
        rotation: !!s.RotationEnabled,
        last_accessed: s.LastAccessedDate?.toISOString()?.split('T')[0] || 'never',
      });
    }
  }, 'secrets-manager');
}

async function discoverSSM() {
  log(16, TOTAL_STEPS, 'Discovering SSM Parameter Store...');
  await safe(async () => {
    const client = new SSMClient(clientConfig);
    let nextToken;
    const allMetadata = [];
    do {
      const res = await client.send(new DescribeParametersCommand({
        NextToken: nextToken,
        MaxResults: 50
      }));
      allMetadata.push(...(res.Parameters || []));
      nextToken = res.NextToken;
    } while (nextToken);

    console.log(`       Found ${allMetadata.length} SSM parameters`);

    // Process in batches of 10 to get values
    for (let i = 0; i < allMetadata.length; i += 10) {
      const batch = allMetadata.slice(i, i + 10);
      const names = batch.map(p => p.Name);

      const valuesRes = await safe(async () =>
        client.send(new GetParametersCommand({ Names: names, WithDecryption: true })), `ssm-values-${i}`);

      const valueMap = {};
      (valuesRes?.Parameters || []).forEach(p => {
        valueMap[p.Name] = p.Value;
      });

      for (const p of batch) {
        const id = `ssm-${p.Name.replace(/\//g, '-')}`;
        const rawValue = valueMap[p.Name] || '';
        const value = p.Type === 'SecureString' ? '[REDACTED]' : rawValue.substring(0, 100);

        addNode(id, 'ssm', p.Name, p.ARN, {
          type: p.Type,
          value: value,
          last_modified: p.LastModifiedDate?.toISOString()?.split('T')[0],
        });
      }
    }
  }, 'ssm-params');
}

// ─── Post-processing: infer cross-service edges ──────────
function inferEdges() {
  console.log('\n  Inferring cross-service edges...');

  const rdsNodes = nodes.filter(n => n.service === 'rds');
  const sqsNodes = nodes.filter(n => n.service === 'sqs');
  const cacheNodes = nodes.filter(n => n.service === 'elasticache');

  for (const node of nodes) {
    if (node.service !== 'lambda' && node.service !== 'ecs') continue;

    // RDS Inference
    if (node.metadata._hints_rds) {
      let matched = false;
      const endpoint = node.metadata._rds_endpoint;

      for (const rds of rdsNodes) {
        // Try to match by endpoint or name
        if (endpoint && endpoint.includes(rds.name.toLowerCase())) {
          addEdge(node.id, rds.id, 'consumes', 0.9, ['env_var_match']);
          matched = true;
        } else if (rds.name && node.id.toLowerCase().includes(rds.name.toLowerCase())) {
          addEdge(node.id, rds.id, 'consumes', 0.7, ['name_match']);
          matched = true;
        }
      }

      // Fallback: connect to all if no clear match but hints exist
      if (!matched) {
        for (const rds of rdsNodes) {
          addEdge(node.id, rds.id, 'consumes', 0.4, ['env_var_hint_generic']);
        }
      }
    }

    // SQS Inference
    if (node.metadata._hints_sqs) {
      for (const sqs of sqsNodes) {
        // Simple name matching for SQS
        if (node.id.toLowerCase().includes(sqs.name.toLowerCase())) {
          addEdge(node.id, sqs.id, 'publishes', 0.8, ['name_match']);
        } else {
          addEdge(node.id, sqs.id, 'publishes', 0.4, ['env_var_hint_generic']);
        }
      }
    }

    // Cache Inference
    if (node.metadata._hints_cache) {
      for (const cache of cacheNodes) {
        addEdge(node.id, cache.id, 'caches', 0.5, ['env_var_hint']);
      }
    }

    // SSM Inference (segment-based heuristic — always runs for lambda/ecs)
    {
      const ssmNodes = nodes.filter(n => n.service === 'ssm');
      const normalize = str => str.toLowerCase().replace(/[_\/]/g, '-').split('-').filter(s => s.length > 2 && !['lbd', 'var', 'ssm', 'pf', 'be', 'fe', 'srv', 'mfe', 'priv', 'pub', 'mw', 'get', 'put', 'post', 'dev', 'qa'].includes(s));
      const nodeSegs = new Set(normalize(node.name));

      if (node.metadata._hints_ssm) {
        const hint = (node.metadata._ssm_hint || '').toLowerCase();
        for (const ssm of ssmNodes) {
          if (hint.includes(ssm.name.toLowerCase()) || ssm.name.toLowerCase().includes(hint)) {
            addEdge(node.id, ssm.id, 'uses', 0.95, ['env_var_ssm_match']);
          }
        }
      } else if (nodeSegs.size > 0) {
        for (const ssm of ssmNodes) {
          const ssmSegs = new Set(normalize(ssm.name));
          const shared = [...nodeSegs].filter(s => ssmSegs.has(s));
          if (shared.length >= 2 || (shared.length === 1 && shared[0].length > 5)) {
            addEdge(node.id, ssm.id, 'uses', 0.75, ['name_segment_ssm']);
          }
        }
      }
    }

    // Secrets Inference (segment-based heuristic — always runs)
    {
      const secretNodes = nodes.filter(n => n.service === 'secretsmanager');
      const normalize = str => str.toLowerCase().replace(/[_\/]/g, '-').split('-').filter(s => s.length > 2 && !['lbd', 'var', 'sm', 'pf', 'be', 'fe', 'srv', 'mfe', 'priv', 'pub', 'mw', 'get', 'put', 'post', 'dev', 'qa', 'db'].includes(s));
      const nodeSegs = new Set(normalize(node.name));

      if (node.metadata._hints_secrets) {
        const secretHint = (node.metadata._secret_hint || '').toLowerCase();
        for (const secret of secretNodes) {
          if (secret.name.toLowerCase().includes(secretHint) || secretHint.includes(secret.name.toLowerCase())) {
            addEdge(node.id, secret.id, 'accesses', 0.95, ['env_var_secret_match']);
          }
        }
      } else if (nodeSegs.size > 0) {
        for (const secret of secretNodes) {
          const secSegs = new Set(normalize(secret.name));
          const shared = [...nodeSegs].filter(s => secSegs.has(s));
          if (shared.length >= 2 || (shared.length === 1 && shared[0].length > 6)) {
            addEdge(node.id, secret.id, 'accesses', 0.75, ['name_segment_secret']);
          }
        }
      }
    }
  } // end for (const node of nodes)

  // ALB / Target Group to ECS Service mapping
  const ecsServices = nodes.filter(n => n.service === 'ecs-service');
  const tgNodes = nodes.filter(n => n.service === 'targetgroup');
  const albNodes = nodes.filter(n => n.service === 'alb');

  console.log(`[inferEdges] ECS Services: ${ecsServices.length}, TGs: ${tgNodes.length}, ALBs: ${albNodes.length}`);

  // Step 1: Link Target Groups to Services
  let tgLinks = 0;
  for (const svc of ecsServices) {
    const svcTgs = svc.metadata._target_groups || [];
    for (const tgArn of svcTgs) {
      const tgNode = tgNodes.find(n => n.arn === tgArn);
      if (tgNode) { addEdge(tgNode.id, svc.id, 'serves', 1.0, ['tg_ecs_link']); tgLinks++; }
    }
  }
  console.log(`[inferEdges] Step 1: Created ${tgLinks} TG->ECS links`);

  // Step 2: Link ALBs to Target Groups
  let albTgLinks = 0;
  for (const tg of tgNodes) {
    for (const lbArn of (tg.metadata.load_balancer_arns || [])) {
      const albNode = albNodes.find(n => n.arn === lbArn);
      if (albNode) { addEdge(albNode.id, tg.id, 'forwards', 1.0, ['alb_tg_link']); albTgLinks++; }
    }
  }
  console.log(`[inferEdges] Step 2: Created ${albTgLinks} ALB->TG links`);

  // Step 2.5: Link API Gateway to ALBs via integration URIs
  const apis = nodes.filter(n => n.service === 'apigateway');
  let apiAlbLinks = 0;
  for (const api of apis) {
    for (const int of (api.metadata.integrations || [])) {
      const uri = int.uri || '';
      const matchingAlb = albNodes.find(a => a.metadata.dns_name && uri.includes(a.metadata.dns_name));
      if (matchingAlb) { addEdge(api.id, matchingAlb.id, 'forwards', 1.0, ['apigw_alb_integration']); apiAlbLinks++; }
    }
  }
  console.log(`[inferEdges] Step 2.5: Created ${apiAlbLinks} API->ALB links`);

  // Step 3: Map CloudFront Origins to ALB/S3/API
  let cfLinks = 0, cfS3 = 0, cfApi = 0, cfAlb = 0, cfHeuristic = 0;
  for (const cf of nodes.filter(n => n.service === 'cloudfront')) {
    for (const domain of (cf.metadata._origins_raw || [])) {
      if (!domain) continue;
      if (domain.includes('.s3.') || domain.endsWith('.s3.amazonaws.com')) {
        addEdge(cf.id, `s3-${domain.split('.')[0]}`, 'distributes', 0.95, ['cloudfront_origin_s3']); cfS3++; cfLinks++;
      } else if (domain.includes('execute-api')) {
        addEdge(cf.id, `apigw-${domain.split('.')[0]}`, 'distributes', 0.9, ['cloudfront_origin_apigw']); cfApi++; cfLinks++;
      } else {
        const matchingAlb = albNodes.find(n => n.metadata.dns_name === domain);
        if (matchingAlb) {
          addEdge(cf.id, matchingAlb.id, 'distributes', 1.0, ['cloudfront_origin_alb']); cfAlb++; cfLinks++;
        } else {
          const matchingApi = apis.find(a => a.id.includes(domain.split('.')[0]));
          if (matchingApi) {
            addEdge(cf.id, matchingApi.id, 'distributes', 0.95, ['cloudfront_origin_api_match']); cfApi++; cfLinks++;
          } else {
            const prefix = domain.split('.')[0].toLowerCase();
            if (prefix.length > 3) {
              for (const svc of ecsServices) {
                if (svc.name.toLowerCase().includes(prefix) || prefix.includes(svc.name.toLowerCase().replace('srv-', ''))) {
                  addEdge(cf.id, svc.id, 'distributes', 0.8, ['name_heuristic_match']); cfHeuristic++; cfLinks++;
                }
              }
            }
          }
        }
      }
    }
  }
  console.log(`[inferEdges] Step 3: Created ${cfLinks} CF links (S3:${cfS3}, API:${cfApi}, ALB:${cfAlb}, Heuristic:${cfHeuristic})`);

  // Step 4: Edge Lifting — propagate through ALB/TG/Cluster nodes
  const technicalServices = new Set(['alb', 'targetgroup', 'ecs']);
  const nodesToRemoveSet = new Set(nodes.filter(n => technicalServices.has(n.service)).map(n => n.id));

  // Remove cluster "contains" edges to avoid noise
  for (let i = edges.length - 1; i >= 0; i--) {
    if (edges[i].relation_type === 'contains' && edges[i].source.startsWith('ecs-')) edges.splice(i, 1);
  }

  for (let round = 0; round < 3; round++) {
    let roundLinks = 0;
    const newEdges = [];
    for (const nodeId of nodesToRemoveSet) {
      const incoming = edges.filter(e => e.target === nodeId);
      const outgoing = edges.filter(e => e.source === nodeId);
      for (const inEdge of incoming) {
        for (const outEdge of outgoing) {
          if (inEdge.source === outEdge.target) continue;
          newEdges.push({ source: inEdge.source, target: outEdge.target, relation_type: outEdge.relation_type, confidence: Math.min(inEdge.confidence, outEdge.confidence), evidence: [...inEdge.evidence, ...outEdge.evidence, 'collapsed_intermediate'] });
          roundLinks++;
        }
      }
    }
    for (const ne of newEdges) addEdge(ne.source, ne.target, ne.relation_type, ne.confidence, ne.evidence);
    console.log(`[inferEdges] Step 4 Round ${round}: Created ${roundLinks} propagated links`);
  }

  // Step 5: Remove technical nodes and their edges
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (nodesToRemoveSet.has(nodes[i].id)) { nodeIds.delete(nodes[i].id); nodes.splice(i, 1); }
  }
  for (let i = edges.length - 1; i >= 0; i--) {
    if (nodesToRemoveSet.has(edges[i].source) || nodesToRemoveSet.has(edges[i].target)) edges.splice(i, 1);
  }

  // Clean up internal hint metadata
  for (const node of nodes) {
    ['_hints_rds', '_hints_cache', '_hints_sqs', '_hints_secrets', '_hints_docdb', '_hints_ecs', '_hints_ssm', '_hints_s3', '_rds_endpoint', '_secret_hint', '_ecs_service_hint', '_ssm_hint'].forEach(k => delete node.metadata[k]);
  }
} // end inferEdges

// ─── Main ─────────────────────────────────────────────────
async function main() {
  const isOffline = args.includes('--offline') || args.includes('--refine');

  console.log('=============================================');
  console.log('  AWS Infrastructure Discovery (Node.js)');
  if (isOffline) console.log('  [MODE: OFFLINE / REFINEMENT]');
  console.log(`  Region:  ${REGION}`);
  console.log(`  Time:    ${new Date().toISOString()}`);
  console.log('=============================================\n');

  let accountId = 'unknown';

  const RAW_OUTPUT_PATH = join(__dirname, '..', 'public', 'discovery-raw.json');

  if (isOffline) {
    console.log('  [OFFLINE] Loading previous discovery data...');
    try {
      // Try raw first, then final output
      let data;
      try {
        data = JSON.parse(readFileSync(RAW_OUTPUT_PATH, 'utf8'));
        console.log(`  Loaded from RAW cache: ${RAW_OUTPUT_PATH}`);
      } catch (e) {
        data = JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'));
        console.log(`  Loaded from FINAL output: ${OUTPUT_PATH}`);
      }

      nodes.push(...(data.nodes || []));
      for (const node of nodes) nodeIds.add(node.id);

      // If we loaded from cache, we might need to restore edges if they were inferred
      if (data.edges) edges.push(...data.edges);

      accountId = data.metadata?.account_id || 'cached';
      console.log(`  Loaded ${nodes.length} nodes and ${edges.length} edges.\n`);
    } catch (e) {
      console.error(`  Error loading offline data: ${e.message}`);
      process.exit(1);
    }
  } else {
    // Get account ID
    await safe(async () => {
      const sts = new STSClient(clientConfig);
      const res = await sts.send(new GetCallerIdentityCommand({}));
      accountId = res.Account;
      console.log(`  Account: ${accountId}\n`);
    }, 'sts');

    // Run all discovery in order
    await safe(() => discoverLambda(), 'lambda');
    await safe(() => discoverApiGatewayREST(), 'apigw-rest');
    await safe(() => discoverApiGatewayHTTP(), 'apigw-http');
    await safe(() => discoverStepFunctions(), 'stepfunctions');
    await safe(() => discoverEC2(), 'ec2');
    await safe(() => discoverECS(), 'ecs');
    await safe(() => discoverELB(), 'elb');
    await safe(() => discoverEKS(), 'eks');
    await safe(() => discoverRDS(), 'rds');
    await safe(() => discoverDynamoDB(), 'dynamodb');
    await safe(() => discoverDocumentDB(), 'documentdb');
    await safe(() => discoverS3(), 's3');
    await safe(() => discoverSQS(), 'sqs');
    await safe(() => discoverSNS(), 'sns');
    await safe(() => discoverEventBridge(), 'eventbridge');
    await safe(() => discoverSSM(), 'ssm');
    await safe(() => discoverAdditional(), 'additional');

    // Save a backup if discovery was at least partially successful
    if (nodes.length > 5) {
      try {
        copyFileSync(OUTPUT_PATH, `${OUTPUT_PATH}.bak`);
      } catch (e) { }
    }

    // Save raw data BEFORE inferEdges/Cleanup
    const rawOutput = {
      metadata: {
        account_id: accountId,
        region: REGION,
        discovered_at: new Date().toISOString(),
      },
      nodes,
      edges
    };
    mkdirSync(join(__dirname, '..', 'public'), { recursive: true });
    writeFileSync(RAW_OUTPUT_PATH, JSON.stringify(rawOutput, null, 2));
    console.log(`  [CACHE] Raw data saved to ${RAW_OUTPUT_PATH}`);
  }

  inferEdges();

  const output = {
    metadata: {
      account_id: accountId,
      region: REGION,
      discovered_at: new Date().toISOString(),
      node_count: nodes.length,
      edge_count: edges.length,
      errors: isOffline ? [] : errors
    },
    nodes,
    edges
  };

  // Ensure public dir exists
  mkdirSync(join(__dirname, '..', 'public'), { recursive: true });
  writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2));

  console.log('\n=============================================');
  console.log('  Discovery Complete!');
  console.log(`  Nodes:  ${nodes.length}`);
  console.log(`  Edges:  ${edges.length}`);
  console.log(`  Errors: ${isOffline ? 0 : errors.length}`);
  console.log(`  Output: ${OUTPUT_PATH}`);
  console.log('=============================================\n');

  if (!isOffline && errors.length > 0) {
    const uniqueErrors = [...new Set(errors)].slice(0, 10);
    console.log(`  ⚠️  ${errors.length} non-fatal errors (some resources may require additional permissions):`);
    for (const err of uniqueErrors) {
      console.log(`     • ${err}`);
    }
    if (errors.length > 10) console.log(`     ... and ${errors.length - 10} more`);
    console.log('\n  Some resources may be missing from the final output due to permissions.\n');
  }
}

main().catch(err => {
  console.error('\nFatal error during AWS discovery:');
  console.error(err);
  process.exit(1);
});
