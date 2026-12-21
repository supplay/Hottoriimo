import { defineBackend } from "@aws-amplify/backend";
import { auth } from "./auth/resource";
import { data } from "./data/resource";

import { Duration, Stack } from "aws-cdk-lib";
import { Rule, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction } from "aws-cdk-lib/aws-events-targets";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Function, Code, Runtime } from "aws-cdk-lib/aws-lambda";
import { resolve } from "node:path";

const backend = defineBackend({
  auth,
  data,
});

backend.auth.resources.cfnResources.cfnUserPool.adminCreateUserConfig = {
  allowAdminCreateUserOnly: true,
};

const table = backend.data.resources.tables.Store;
const stack = Stack.of(table);
const expire = new Function(stack, "ExpireStoreLocation", {
  runtime: Runtime.NODEJS_22_X,
  code: Code.fromAsset(resolve("amplify/expire")),
  handler: "index.handler",
  timeout: Duration.seconds(15),
  environment: { STORE_TABLE: table.tableName },
});
expire.addToRolePolicy(new PolicyStatement({
  actions: ["dynamodb:UpdateItem"],
  resources: [table.tableArn],
  conditions: { "ForAllValues:StringEquals": { "dynamodb:LeadingKeys": ["KEI-VAN-001"] } },
}));
new Rule(stack, "CheckStoreLocation", {
  schedule: Schedule.rate(Duration.minutes(1)),
  targets: [new LambdaFunction(expire)],
});
