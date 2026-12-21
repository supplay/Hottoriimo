import { DynamoDBClient, UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import { expireStore } from "./store.mjs";

const client = new DynamoDBClient({});
export const handler = () => expireStore(
  input => client.send(new UpdateItemCommand(input)), process.env.STORE_TABLE, Date.now()
);
