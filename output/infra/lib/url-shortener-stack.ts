import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export class UrlShortenerStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ──────────────────────────────────────────────
    // Tags — applied to every resource in the stack
    // ──────────────────────────────────────────────
    cdk.Tags.of(this).add('Project', 'multi-agent-swe-poc');

    // ──────────────────────────────────────────────
    // DynamoDB table
    // ──────────────────────────────────────────────
    // NOTE: The backend currently uses an in-memory Map and does NOT talk to this
    // table. The table is provisioned here so that a future engineer can wire it
    // up without an infra change. See DEPLOYMENT.md for the full PoC caveat.
    const table = new dynamodb.Table(this, 'LinksTable', {
      tableName: 'UrlShortenerLinks',
      partitionKey: { name: 'code', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST, // on-demand
      removalPolicy: cdk.RemovalPolicy.DESTROY, // PoC: destroy on stack delete
      pointInTimeRecovery: false, // PoC: not needed
    });

    // ──────────────────────────────────────────────
    // Lambda function
    // ──────────────────────────────────────────────
    const apiFn = new lambda.Function(this, 'UrlShortenerApi', {
      functionName: 'UrlShortenerApi',
      // Asset path is relative to this file at synth time. The backend's
      // `npm run build` must have been run first so that `../backend/dist`
      // contains `lambda.js` exporting a `handler` symbol.
      code: lambda.Code.fromAsset('../backend/dist'),
      handler: 'lambda.handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      architecture: lambda.Architecture.ARM_64, // Graviton2 — cheaper & faster
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      environment: {
        // TABLE_NAME wired from the table resource — the backend will use this
        // env var once it is connected to DynamoDB (currently in-memory only).
        TABLE_NAME: table.tableName,

        // BASE_URL is used by the backend to construct the shortUrl field
        // returned in POST /api/shorten responses.
        //
        // TODO: After the first deploy, replace the placeholder below with the
        // actual CloudFront distribution domain name (visible in stack outputs
        // as "CloudFrontUrl") and redeploy, OR set it to a custom domain if
        // you configure one later.
        //
        // Example: https://d1234abcdef.cloudfront.net
        BASE_URL: 'https://REPLACE_WITH_CLOUDFRONT_DOMAIN_AFTER_FIRST_DEPLOY',
      },
    });

    // Least-privilege DynamoDB permissions scoped strictly to this table's ARN.
    // We only grant the three operations the backend will need once wired up.
    // A wildcard on the table ARN is NOT used; the grant targets the exact ARN.
    apiFn.addToRolePolicy(new iam.PolicyStatement({
      sid: 'DynamoDbTableAccess',
      effect: iam.Effect.ALLOW,
      actions: [
        'dynamodb:GetItem',
        'dynamodb:PutItem',
        'dynamodb:Query',
      ],
      // Scoped to this specific table — no wildcard.
      resources: [table.tableArn],
    }));

    // ──────────────────────────────────────────────
    // API Gateway HTTP API (v2) — cheaper than REST API
    // ──────────────────────────────────────────────
    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'UrlShortenerHttpApi',
      // CORS is handled inside the Express app (which uses the cors middleware).
      // We disable API Gateway's own CORS handling to avoid double-header issues.
      corsPreflight: undefined,
      // $default stage is created automatically with no stage prefix in the URL.
      createDefaultStage: true,
    });

    // Lambda integration — all routes hit the same Lambda function.
    // The Express router inside the Lambda handles path-based dispatch.
    const lambdaIntegration = new apigwv2integrations.HttpLambdaIntegration(
      'LambdaIntegration',
      apiFn,
      { payloadFormatVersion: apigwv2.PayloadFormatVersion.VERSION_2_0 },
    );

    // Catch-all $default route — covers /api/shorten, /api/links/:code, /:code
    httpApi.addRoutes({
      path: '/{proxy+}',
      methods: [apigwv2.HttpMethod.ANY],
      integration: lambdaIntegration,
    });

    // Also handle requests to the bare root path (e.g., health checks)
    httpApi.addRoutes({
      path: '/',
      methods: [apigwv2.HttpMethod.ANY],
      integration: lambdaIntegration,
    });

    // ──────────────────────────────────────────────
    // S3 bucket — frontend static assets
    // ──────────────────────────────────────────────
    const siteBucket = new s3.Bucket(this, 'FrontendBucket', {
      // Completely private — CloudFront accesses it via OAC, not public URLs.
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      publicReadAccess: false,
      // No ACLs: use bucket policies only (modern S3 best practice).
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // PoC: destroy on stack delete
      autoDeleteObjects: true, // CDK custom resource cleans up objects on destroy
    });

    // ──────────────────────────────────────────────
    // CloudFront Origin Access Control (OAC)
    // OAC is the modern replacement for OAI — no separate IAM identity needed.
    // ──────────────────────────────────────────────
    const oac = new cloudfront.S3OriginAccessControl(this, 'OAC', {
      description: 'OAC for URL Shortener frontend S3 bucket',
      signing: cloudfront.Signing.SIGV4_NO_OVERRIDE,
    });

    // S3 origin using OAC
    const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(siteBucket, {
      originAccessControl: oac,
    });

    // ──────────────────────────────────────────────
    // CloudFront distribution
    // ──────────────────────────────────────────────
    const distribution = new cloudfront.Distribution(this, 'CfDistribution', {
      comment: 'URL Shortener SPA + API passthrough',
      // Default behavior: serve the React SPA from S3.
      defaultBehavior: {
        origin: s3Origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
      },
      // SPA routing: return index.html for any 403/404 from S3 so that
      // client-side React Router handles the path.
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
      ],
      defaultRootObject: 'index.html',
      // Minimum TLS 1.2 enforced by CloudFront default.
    });

    // ──────────────────────────────────────────────
    // Stack outputs
    // ──────────────────────────────────────────────
    new cdk.CfnOutput(this, 'TableName', {
      description: 'DynamoDB table name',
      value: table.tableName,
      exportName: 'UrlShortenerTableName',
    });

    new cdk.CfnOutput(this, 'ApiUrl', {
      description: 'HTTP API endpoint URL (set as BASE_URL in Lambda env after deploy)',
      value: httpApi.apiEndpoint,
      exportName: 'UrlShortenerApiUrl',
    });

    new cdk.CfnOutput(this, 'CloudFrontUrl', {
      description: 'CloudFront distribution URL (use this as BASE_URL in Lambda env)',
      value: `https://${distribution.distributionDomainName}`,
      exportName: 'UrlShortenerCloudFrontUrl',
    });

    new cdk.CfnOutput(this, 'FrontendBucketName', {
      description: 'S3 bucket name — upload the Vite build output here',
      value: siteBucket.bucketName,
      exportName: 'UrlShortenerFrontendBucket',
    });

    new cdk.CfnOutput(this, 'CloudFrontDistributionId', {
      description: 'CloudFront distribution ID — needed to invalidate cache after FE deploy',
      value: distribution.distributionId,
      exportName: 'UrlShortenerCfDistributionId',
    });
  }
}
