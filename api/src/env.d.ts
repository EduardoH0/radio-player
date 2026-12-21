interface Env {
    ENVIRONMENT: "development" | "production";
    API_TOKEN: string;
    PUBLIC_IMAGES_BASE: string;
    BUCKET: R2Bucket;
}
