// Jedyna lista kategorii aktualności: korzysta z niej strona, schemat treści i panel.
export const KATEGORIE = {
  'biwaki-wycieczki': { nazwa: 'Biwaki i wycieczki', styl: 'bg-primary-100 text-primary-800' },
  'wydarzenia-sportowe': { nazwa: 'Wydarzenia sportowe', styl: 'bg-blue-100 text-blue-800' },
  'wydarzenia-spoleczne': { nazwa: 'Wydarzenia społeczne', styl: 'bg-accent-100 text-accent-800' },
  'zebrania-organizacyjne': { nazwa: 'Zebrania i sprawy organizacyjne', styl: 'bg-gray-100 text-gray-700' },
  'programy-dotacyjne': { nazwa: 'Programy dotacyjne', styl: 'bg-secondary-100 text-secondary-800' },
} as const;

export type Kategoria = keyof typeof KATEGORIE;
export const KLUCZE_KATEGORII = Object.keys(KATEGORIE) as [Kategoria, ...Kategoria[]];
