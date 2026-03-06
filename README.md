# AWS Infrastructure Graph Dashboard

Dashboard interactivo con React Flow para visualizar la infraestructura de AWS y las relaciones entre servicios.

## Quick Start

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev

# Build para producción
npm run build
```

## Estructura del Proyecto

```
src/
├── types.ts                    # Tipos, definiciones de servicios AWS, colores
├── App.tsx                     # Entry point
├── components/
│   ├── Dashboard.tsx           # Componente principal con React Flow
│   ├── AwsNode.tsx             # Nodo custom para cada servicio AWS
│   ├── Sidebar.tsx             # Filtros, búsqueda, stats, upload JSON
│   └── DetailPanel.tsx         # Panel lateral con detalles del nodo seleccionado
├── data/
│   └── mock-infrastructure.ts  # Datos de ejemplo (35+ nodos)
scripts/
└── discover-aws.sh             # Script de descubrimiento AWS CLI
```

## Cómo Conectar con tu Infraestructura Real

### 1. Ejecutar el script de descubrimiento

Requiere AWS CLI v2 configurado y `jq`:

```bash
chmod +x scripts/discover-aws.sh
./scripts/discover-aws.sh us-east-1
```

Genera `discovery-output.json` con todos los recursos y conexiones.

### 2. Cargar en el dashboard

Usa el botón **"Load discovery JSON"** en el sidebar del dashboard para cargar el archivo generado.

### Servicios que descubre

| Servicio       | Nodos | Relaciones detectadas                          |
|----------------|-------|-------------------------------------------------|
| Lambda         | ✅    | Event source mappings, API integrations         |
| API Gateway    | ✅    | REST + HTTP APIs, Lambda integrations           |
| Step Functions | ✅    | Lambda/SQS targets en definición                |
| EC2            | ✅    | VPC associations                                |
| ECS            | ✅    | Task definitions, env vars                      |
| EKS            | ✅    | Cluster metadata                                |
| RDS            | ✅    | Engine, Multi-AZ, tags                          |
| DynamoDB       | ✅    | Streams, GSIs, billing mode                     |
| DocumentDB     | ✅    | Cluster instances                               |
| S3             | ✅    | Event notifications → Lambda/SQS/SNS            |
| SQS            | ✅    | DLQ chains, Lambda triggers                     |
| SNS            | ✅    | Subscriptions → Lambda/SQS                      |
| EventBridge    | ✅    | Rules → Lambda/SQS/Step Functions               |

## Agregar Nuevos Servicios

1. Agrega la definición en `src/types.ts` → `SERVICE_DEFS`
2. Agrega los nodos/edges en tu JSON de descubrimiento
3. El dashboard los renderiza automáticamente

## Features

- **Grafo interactivo** — drag, zoom, pan con React Flow
- **Filtros por servicio** — toggle por tipo de recurso AWS
- **Búsqueda** — por nombre, servicio, tag, o repo de GitLab
- **Umbral de confianza** — slider para filtrar edges por certeza
- **Highlight de conexiones** — click en un nodo resalta sus dependencias
- **Panel de detalle** — metadata, tags, repos, conexiones in/out
- **Minimap** — navegación rápida del grafo completo
- **Upload JSON** — carga datos reales desde el script de discovery
