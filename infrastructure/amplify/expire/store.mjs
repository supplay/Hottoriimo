export async function expireStore(update, table, now) {
  // AppSync writes UTC timestamps. Check freshness atomically with the update.
  const cutoff = new Date(now - 180_000).toISOString();
  try {
    await update({
      TableName: table,
      Key: { id: { S: "KEI-VAN-001" } },
      ConditionExpression: "(#at <= :cutoff AND #open = :yes) OR (#open = :no AND (attribute_type(#lat, :number) OR attribute_type(#lng, :number)))",
      UpdateExpression: "SET #open = :no, #at = :now REMOVE #lat, #lng",
      ExpressionAttributeNames: {
        "#at": "updatedAt", "#open": "isOperating", "#lat": "lat", "#lng": "lng",
      },
      ExpressionAttributeValues: {
        ":cutoff": { S: cutoff }, ":now": { S: new Date(now).toISOString() },
        ":yes": { BOOL: true }, ":no": { BOOL: false }, ":number": { S: "N" },
      },
    });
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}
