export type AwsServiceCategory =
  | 'compute'
  | 'database'
  | 'storage'
  | 'networking'
  | 'integration'
  | 'orchestration'
  | 'other';

export interface AwsServiceDef {
  label: string;
  category: AwsServiceCategory;
  icon: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const SERVICE_DEFS: Record<string, AwsServiceDef> = {
  lambda: {
    label: 'Lambda',
    category: 'compute',
    icon: 'λ',
    color: '#FF9900',
    bgColor: '#1a1206',
    borderColor: '#FF9900',
  },
  ec2: {
    label: 'EC2',
    category: 'compute',
    icon: '⬡',
    color: '#FF9900',
    bgColor: '#1a1206',
    borderColor: '#FF9900',
  },
  ecs: {
    label: 'ECS',
    category: 'compute',
    icon: '◎',
    color: '#FF9900',
    bgColor: '#1a1206',
    borderColor: '#FF9900',
  },
  eks: {
    label: 'EKS',
    category: 'compute',
    icon: '⎈',
    color: '#326CE5',
    bgColor: '#0a1320',
    borderColor: '#326CE5',
  },
  rds: {
    label: 'RDS',
    category: 'database',
    icon: '⛁',
    color: '#3B48CC',
    bgColor: '#0a0b1f',
    borderColor: '#3B48CC',
  },
  dynamodb: {
    label: 'DynamoDB',
    category: 'database',
    icon: '⚡',
    color: '#3B48CC',
    bgColor: '#0a0b1f',
    borderColor: '#3B48CC',
  },
  documentdb: {
    label: 'DocumentDB',
    category: 'database',
    icon: '🍃',
    color: '#13AA52',
    bgColor: '#051a0c',
    borderColor: '#13AA52',
  },
  s3: {
    label: 'S3',
    category: 'storage',
    icon: '◉',
    color: '#3F8624',
    bgColor: '#0c1608',
    borderColor: '#3F8624',
  },
  apigateway: {
    label: 'API Gateway',
    category: 'networking',
    icon: '⇌',
    color: '#8C4FFF',
    bgColor: '#120a22',
    borderColor: '#8C4FFF',
  },
  sqs: {
    label: 'SQS',
    category: 'integration',
    icon: '☰',
    color: '#E7157B',
    bgColor: '#1f0512',
    borderColor: '#E7157B',
  },
  sns: {
    label: 'SNS',
    category: 'integration',
    icon: '📡',
    color: '#E7157B',
    bgColor: '#1f0512',
    borderColor: '#E7157B',
  },
  eventbridge: {
    label: 'EventBridge',
    category: 'integration',
    icon: '⚡',
    color: '#E7157B',
    bgColor: '#1f0512',
    borderColor: '#E7157B',
  },
  stepfunctions: {
    label: 'Step Functions',
    category: 'orchestration',
    icon: '⟐',
    color: '#E7157B',
    bgColor: '#1f0512',
    borderColor: '#E7157B',
  },
  cloudfront: {
    label: 'CloudFront',
    category: 'networking',
    icon: '🌐',
    color: '#8C4FFF',
    bgColor: '#120a22',
    borderColor: '#8C4FFF',
  },
  elasticache: {
    label: 'ElastiCache',
    category: 'database',
    icon: '⚡',
    color: '#3B48CC',
    bgColor: '#0a0b1f',
    borderColor: '#3B48CC',
  },
  cognito: {
    label: 'Cognito',
    category: 'networking',
    icon: '🔐',
    color: '#DD344C',
    bgColor: '#1f0509',
    borderColor: '#DD344C',
  },
  secretsmanager: {
    label: 'Secrets Manager',
    category: 'other',
    icon: '🔑',
    color: '#DD344C',
    bgColor: '#1f0509',
    borderColor: '#DD344C',
  },
  cloudwatch: {
    label: 'CloudWatch',
    category: 'other',
    icon: '📊',
    color: '#E7157B',
    bgColor: '#1f0512',
    borderColor: '#E7157B',
  },
  ssm: {
    label: 'Parameter Store',
    category: 'other',
    icon: '📝',
    color: '#596773',
    bgColor: '#0d1117',
    borderColor: '#596773',
  },
  alb: {
    label: 'Load Balancer',
    category: 'networking',
    icon: '⚖️',
    color: '#8C4FFF',
    bgColor: '#10061e',
    borderColor: '#8C4FFF',
  },
  targetgroup: {
    label: 'Target Group',
    category: 'networking',
    icon: '🎯',
    color: '#8C4FFF',
    bgColor: '#10061e',
    borderColor: '#8C4FFF',
  },
};

export const CATEGORY_COLORS: Record<AwsServiceCategory, string> = {
  compute: '#FF9900',
  database: '#3B48CC',
  storage: '#3F8624',
  networking: '#8C4FFF',
  integration: '#E7157B',
  orchestration: '#E7157B',
  other: '#596773',
};

export const CATEGORY_LABELS: Record<AwsServiceCategory, string> = {
  compute: 'Compute',
  database: 'Database',
  storage: 'Storage',
  networking: 'Networking',
  integration: 'Integration',
  orchestration: 'Orchestration',
  other: 'Other',
};

export type RelationType =
  | 'triggers'
  | 'consumes'
  | 'stores'
  | 'publishes'
  | 'subscribes'
  | 'authenticates'
  | 'caches'
  | 'distributes'
  | 'monitors'
  | 'reads_secrets';

export const RELATION_STYLES: Record<RelationType, { color: string; label: string; dash?: string }> = {
  triggers: { color: '#FF9900', label: 'Triggers' },
  consumes: { color: '#3B48CC', label: 'Consumes' },
  stores: { color: '#3F8624', label: 'Stores' },
  publishes: { color: '#E7157B', label: 'Publishes' },
  subscribes: { color: '#E7157B', label: 'Subscribes', dash: '5,5' },
  authenticates: { color: '#DD344C', label: 'Authenticates', dash: '3,3' },
  caches: { color: '#3B48CC', label: 'Caches', dash: '8,4' },
  distributes: { color: '#8C4FFF', label: 'Distributes' },
  monitors: { color: '#596773', label: 'Monitors', dash: '2,4' },
  reads_secrets: { color: '#DD344C', label: 'Reads Secrets', dash: '4,4' },
};

export interface InfraNode {
  id: string;
  service: string;
  name: string;
  arn?: string;
  region?: string;
  tags?: Record<string, string>;
  metadata?: Record<string, any>;
  gitlab_repos?: string[];
  discovery_source?: string[];
}

export interface InfraEdge {
  source: string;
  target: string;
  relation_type: RelationType;
  evidence?: string[];
  confidence?: number;
}

export interface InfraGraph {
  nodes: InfraNode[];
  edges: InfraEdge[];
  metadata?: {
    account_id?: string;
    region?: string;
    discovered_at?: string;
  };
}
