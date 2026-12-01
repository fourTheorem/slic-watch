import { test } from 'tap'

import addAlarms from '../alarms'
import defaultConfig from '../../inputs/default-config'
import { createTestCloudFormationTemplate, albCfTemplate, createTestConfig, testAlarmActionsConfig } from '../../tests/testing-utils'
import { getResourcesByType } from '../../cf-template'

test('Alarms create all service alarms', (t) => {
  const compiledTemplate = createTestCloudFormationTemplate()
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, compiledTemplate)
  const namespaces = new Set()
  for (const resource of Object.values(
    getResourcesByType('AWS::CloudWatch::Alarm', compiledTemplate)
  )) {
    if (resource.Properties?.Namespace != null) {
      namespaces.add(resource.Properties.Namespace)
    }
  }
  t.same(namespaces, new Set(['AWS/Lambda', 'AWS/ApiGateway', 'AWS/States', 'AWS/DynamoDB', 'AWS/Kinesis', 'AWS/SQS', 'AWS/ECS', 'AWS/SNS', 'AWS/Events', 'AWS/S3']))
  t.end()
})

test('Alarms create all ALB service alarms', (t) => {
  const compiledTemplate = createTestCloudFormationTemplate(albCfTemplate)
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, compiledTemplate)
  const namespaces = new Set()
  for (const resource of Object.values(
    getResourcesByType('AWS::CloudWatch::Alarm', compiledTemplate)
  )) {
    if (resource.Properties?.Namespace != null) {
      namespaces.add(resource.Properties.Namespace)
    }
  }
  t.same(namespaces, new Set(['AWS/Lambda', 'AWS/ApplicationELB', 'AWS/S3']))
  t.end()
})

test('Alarms are not created when disabled globally', (t) => {
  const config = createTestConfig(
    defaultConfig.alarms,
    {
      enabled: false
    }
  )
  const compiledTemplate = createTestCloudFormationTemplate()
  addAlarms(config, testAlarmActionsConfig, compiledTemplate)

  const alarmsCreated = getResourcesByType('AWS::CloudWatch::Alarm', compiledTemplate)

  t.same({}, alarmsCreated)
  t.end()
})

test('Alarm names are prefixed when a prefix is configured', (t) => {
  const withoutPrefix = createTestCloudFormationTemplate(albCfTemplate)
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, withoutPrefix)
  const withPrefix = createTestCloudFormationTemplate(albCfTemplate)
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, withPrefix, 'env1-')

  const plain = getResourcesByType('AWS::CloudWatch::Alarm', withoutPrefix)
  const prefixed = getResourcesByType('AWS::CloudWatch::Alarm', withPrefix)
  t.same(Object.keys(prefixed), Object.keys(plain))
  t.ok(Object.keys(plain).length > 0)

  for (const [logicalId, alarm] of Object.entries(prefixed)) {
    const original = plain[logicalId].Properties?.AlarmName
    const name = alarm.Properties?.AlarmName
    if (typeof original === 'string') {
      t.equal(name, `env1-${original}`)
    } else {
      t.same(JSON.parse(JSON.stringify(name)), { 'Fn::Join': ['', ['env1-', JSON.parse(JSON.stringify(original))]] })
    }
  }
  t.end()
})

test('Alarm names are unchanged when the prefix is empty', (t) => {
  const withoutPrefix = createTestCloudFormationTemplate(albCfTemplate)
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, withoutPrefix)
  const emptyPrefix = createTestCloudFormationTemplate(albCfTemplate)
  addAlarms(defaultConfig.alarms, testAlarmActionsConfig, emptyPrefix, '')
  t.same(
    JSON.parse(JSON.stringify(emptyPrefix)),
    JSON.parse(JSON.stringify(withoutPrefix))
  )
  t.end()
})
