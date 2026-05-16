#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { UrlShortenerStack } from '../lib/url-shortener-stack';

const app = new cdk.App();

new UrlShortenerStack(app, 'UrlShortenerStack', {
  env: {
    // Deploy to eu-west-1 (Ireland) as specified in PLAN.md.
    // Account is read from the AWS CLI profile / environment at deploy time.
    region: 'eu-west-1',
  },
  description: 'URL Shortener PoC — Lambda + HTTP API + DynamoDB + S3 + CloudFront',
});

app.synth();
