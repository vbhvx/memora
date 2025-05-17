/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    // The standard public pages are static siblings of the landing, served at clean URLs.
    return {
      beforeFiles: ['explore', 'pricing', 'docs', 'about', 'contact'].map((page) => ({
        source: `/${page}`,
        destination: `/landing/${page}.html`,
      })),
    };
  },
};

export default nextConfig;
