import serverless from "serverless-http";
import app from "./app";

/**
 * AWS Lambda handler.
 *
 * The CDK stack in output/infra/ references this as:
 *   handler: "lambda.handler"
 *   asset:   "../backend/dist"
 *
 * After `npm run build`, tsc outputs this file as dist/lambda.js,
 * which exports the named `handler` symbol.
 */
export const handler = serverless(app);
