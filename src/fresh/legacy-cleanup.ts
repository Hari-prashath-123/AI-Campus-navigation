/** Remove only data belonging to the retired application on this browser origin. */
export function clearLegacyStorage(storage: Storage): number {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key && (key.startsWith('omnicampus_') || key.startsWith('editor-shapes-') || key === 'campus-navigation-v2')) keys.push(key);
  }
  keys.forEach(key => storage.removeItem(key));
  return keys.length;
}
