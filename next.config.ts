import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Lease documents are uploaded to Dropbox through a Server Action
    // (uploadLeaseDocument). Next's default 1MB body limit rejected any
    // ordinary scanned PDF with a "This page couldn't load" server error;
    // real files run to 20MB+ (a SingleKey report was 21MB). Dropbox's
    // own simple-upload limit is 150MB, so 50MB leaves headroom without
    // inviting huge uploads.
    serverActions: {
      bodySizeLimit: "50mb",
    },
    // src/proxy.ts (auth) runs on every route, including Server Action
    // POSTs, and buffers the body up to this size (default 10MB) — it has
    // to be at least as large as bodySizeLimit or bigger uploads are cut
    // off before they reach the action.
    proxyClientMaxBodySize: "50mb",
  },
};

export default nextConfig;
