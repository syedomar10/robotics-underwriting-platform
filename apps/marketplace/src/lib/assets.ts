/** Public assets are served under the app's basePath (see next.config.ts). Keep the two in step. */
export const BASE_PATH = "/marketplace";
export const asset = (path: string) => `${BASE_PATH}${path}`;
export const robotImage = (file: string) => asset(`/images/robots/${file}`);
