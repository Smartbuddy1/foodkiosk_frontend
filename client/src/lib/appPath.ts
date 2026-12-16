export function appPath(relativePath: string) {
  return import.meta.env.BASE_URL + relativePath;
}
