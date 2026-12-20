interface Env {
    ENVIRONMENT: "development" | "production";
    API_TOKEN: string;
    BUCKET: R2Bucket;
}
