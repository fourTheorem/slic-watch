import type Resource from 'cloudform-types/types/resource'
import type Template from 'cloudform-types/types/template'

import { cascade } from '../inputs/cascading-config'
import type {
  AlarmActionsConfig,
  AlarmTemplate,
  SlicWatchAlarmConfig,
  SlicWatchCascadedAlarmsConfig, SlicWatchMergedConfig
} from './alarm-types'

import createLambdaAlarms from './lambda'
import createApiGatewayAlarms from './api-gateway'
import createStatesAlarms from './step-functions'
import createDynamoDbAlarms from './dynamodb'
import createKinesisAlarms from './kinesis'
import createSQSAlarms from './sqs'
import createECSAlarms from './ecs'
import createSnsAlarms from './sns'
import createRuleAlarms from './eventbridge'
import createAlbAlarms from './alb'
import createAlbTargetAlarms from './alb-target-group'
import createAppSyncAlarms from './appsync'
import createS3Alarms from './s3'
import { addResource } from '../cf-template'
import { prefixAlarmName } from './alarm-utils'

/**
 * Add Alarm resources for all supported and enabled services and metrics
 *
 * @param alarmProperties The cascaded SLIC Watch alarm configuration (still without optional alarm properties like EvaluatedPeriods)
 * @param functionAlarmProperties Specific properties optionally set per Lambda function
 * @param alarmActionsConfig Defines whether actions occur when alarms change status
 * @param compiledTemplate The template to which alarms will be added
 * @param alarmNamePrefix Optional literal prefix for every alarm name, to keep names unique across stacks
 */
export default function addAlarms (
  alarmProperties: SlicWatchCascadedAlarmsConfig<SlicWatchAlarmConfig>,
  alarmActionsConfig: AlarmActionsConfig,
  compiledTemplate: Template,
  alarmNamePrefix?: string
) {
  const {
    Lambda: lambdaConfig,
    ApiGateway: apiGwConfig,
    States: sfConfig,
    DynamoDB: dynamoDbConfig,
    Kinesis: kinesisConfig,
    SQS: sqsConfig,
    ECS: ecsConfig,
    SNS: snsConfig,
    Events: ruleConfig,
    ApplicationELB: albConfig,
    ApplicationELBTarget: albTargetConfig,
    AppSync: appSyncConfig,
    S3: s3Config,
    enabled
  } = cascade(alarmProperties) as SlicWatchCascadedAlarmsConfig<SlicWatchMergedConfig>

  const funcsWithConfig: Array<{ config: SlicWatchMergedConfig, alarmFunc: any }> = [
    { config: apiGwConfig, alarmFunc: createApiGatewayAlarms },
    { config: sfConfig, alarmFunc: createStatesAlarms },
    { config: dynamoDbConfig, alarmFunc: createDynamoDbAlarms },
    { config: kinesisConfig, alarmFunc: createKinesisAlarms },
    { config: sqsConfig, alarmFunc: createSQSAlarms },
    { config: ecsConfig, alarmFunc: createECSAlarms },
    { config: snsConfig, alarmFunc: createSnsAlarms },
    { config: ruleConfig, alarmFunc: createRuleAlarms },
    { config: albConfig, alarmFunc: createAlbAlarms },
    { config: albTargetConfig, alarmFunc: createAlbTargetAlarms },
    { config: appSyncConfig, alarmFunc: createAppSyncAlarms },
    { config: lambdaConfig, alarmFunc: createLambdaAlarms },
    { config: s3Config, alarmFunc: createS3Alarms }
  ]
  const resources = {}

  if (enabled) {
    for (const { config, alarmFunc } of funcsWithConfig) {
      Object.assign(resources, alarmFunc(config, alarmActionsConfig, compiledTemplate))
    }
  }
  for (const [resourceName, resource] of Object.entries(resources)) {
    if (alarmNamePrefix != null && alarmNamePrefix !== '') {
      prefixAlarmName(resource as AlarmTemplate, alarmNamePrefix)
    }
    addResource(resourceName, resource as Resource, compiledTemplate)
  }
}
