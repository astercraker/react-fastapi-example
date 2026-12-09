const regionNames = new Intl.DisplayNames(["es"], { type: "region" });

export function countryName(code: string | null): string {
  if (!code) return "Desconocido";
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}
