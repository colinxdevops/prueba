import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Para la imagen Docker de la VM 150 (copia solo lo necesario para correr)
  output: "standalone",
  experimental: {
    agentFeedback: true,
    serverActions: {
      // Fotos de hasta 5 MB + el resto del formulario
      bodySizeLimit: "6mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
