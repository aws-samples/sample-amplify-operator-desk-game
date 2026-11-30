import { defineConfig, loadEnv } from "vite-plus";

// The backend URL and publishable key reach the browser bundle through `define`.
// Amplify sets both for every build of an app with a backend. Locally they come
// from the shell or from .env.local (see .env.sample). Both are safe in the
// browser: the publishable key only grants `anon` or the signed-in user, and row
// level security guards the table. Never inline anything that bypasses it.
export default defineConfig(({ mode }) => {
  // Reads only AMPLIFY_* names from the .env files; the shell wins over a file.
  const fileEnv = loadEnv(mode, import.meta.dirname, "AMPLIFY_");
  const value = (name: string) => process.env[name] ?? fileEnv[name] ?? "";
  return {
    define: {
      "import.meta.env.AMPLIFY_BACKEND_URL": JSON.stringify(value("AMPLIFY_BACKEND_URL")),
      "import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY": JSON.stringify(
        value("AMPLIFY_BACKEND_PUBLISHABLE_KEY"),
      ),
    },
  };
});
