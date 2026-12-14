import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The employees screen moved out of the owner area when the MOD got access to it.
  async redirects() {
    return [{ source: "/admin/employees/:path*", destination: "/employees/:path*", permanent: false }];
  },
};

export default nextConfig;
