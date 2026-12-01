import { merge } from 'lodash'
import type Serverless from 'serverless'
import type Hooks from 'serverless-hooks-plugin'
import { type Template } from 'cloudform-types'
import type Resource from 'cloudform-types/types/resource'
import { addAlarms, addDashboard, pluginConfigSchema, functionConfigSchema } from '../core/index'
import { resolveSlicWatchConfig, type ResolvedConfiguration, type SlicWatchConfig } from '../core/inputs/general-config'
import { setLogger } from '../core/logging'

export class ServerlessPluginError extends Error {
  constructor (message: string) {
    super(message)
    this.name = 'ServerlessError'
  }
}

interface ServerlessPluginUtils {
  log: Record<string, unknown> // The Serverless Framework's logger which may be used by plugins to create output
}

interface ServerlessFunctionConfig {
  slicWatch?: SlicWatchConfig
}

class ServerlessPlugin {
  serverless: Serverless
  hooks: Hooks

  /**
     * Plugin constructor according to the Serverless Framework plugin signature
     *
     * @param {*} serverless The Serverless instance
     */
  constructor (serverless: Serverless, _cliOptions: Record<string, unknown>, pluginUtils: ServerlessPluginUtils) {
    this.serverless = serverless

    if (serverless.service.provider.name !== 'aws') {
      throw new ServerlessPluginError('SLIC Watch only supports AWS')
    }

    // Serverless framework provides the logger we must use to output updates and errors
    setLogger(pluginUtils.log)

    if (serverless.configSchemaHandler != null) {
      serverless.configSchemaHandler.defineCustomProperties(pluginConfigSchema)
      serverless.configSchemaHandler.defineFunctionProperties('aws', functionConfigSchema)
    }

    // Use the latest possible hook to ensure that `Resources` are included in the compiled Template
    this.hooks = { 'after:aws:package:finalize:mergeCustomProviderResources': this.createSlicWatchResources.bind(this) }
  }

  /**
   * Modify the CloudFormation template before the package is finalized
   */
  createSlicWatchResources () {
    const slicWatchConfig: SlicWatchConfig = this.serverless.service.custom?.slicWatch ?? {}

    let config: ResolvedConfiguration
    try {
      config = resolveSlicWatchConfig(slicWatchConfig)
    } catch (err) {
      throw new ServerlessPluginError((err as Error).message)
    }

    if (config.enabled) {
      const awsProvider = this.serverless.getProvider('aws')

      const compiledTemplate = this.serverless.service.provider.compiledCloudFormationTemplate as Template
      const templateResources = (compiledTemplate.Resources ?? {}) as Record<string, Resource>
      compiledTemplate.Resources = templateResources
      const additionalResources = this.serverless.service.resources as Partial<Template> | undefined

      // Each Lambda Function declared in serverless.yml may have a slicWatch configuration
      // to set configuration overrides for the specific function. We transform those into
      // CloudFormation Metadata on the generate AWS::Lambda::Function resource
      const allFunctions = this.serverless.service.getAllFunctions() as string[]
      this.serverless.cli.log(`Setting SLIC Watch configuration for ${allFunctions}`)

      for (const funcName of allFunctions) {
        const func = this.serverless.service.getFunction(funcName) as ServerlessFunctionConfig
        const funcConfig = func.slicWatch ?? {}
        const functionLogicalId = awsProvider.naming.getLambdaLogicalId(funcName)
        const functionResource = templateResources[functionLogicalId]
        if (functionResource != null) {
          functionResource.Metadata = {
            ...(functionResource.Metadata ?? {}),
            slicWatch: funcConfig
          }
        }
      }

      if (additionalResources != null) {
        merge(compiledTemplate, additionalResources)
      }
      addDashboard(config.dashboard, compiledTemplate)
      addAlarms(config.alarms, config.alarmActionsConfig, compiledTemplate, config.alarmNamePrefix)
    }
  }
}

export default ServerlessPlugin
