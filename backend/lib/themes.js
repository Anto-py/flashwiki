// Extraction du thème d'une carte depuis son source_file.
// Deux familles : le wiki (Memoire/_wiki/<theme>/…) et code_academie
// (CodeAcademie/<theme>/<leçon>). Tout le reste tombe dans « autres ».
// Le thème ne contient jamais de « / » (nettoyé à l'import).

export function themeOf(sourceFile) {
  const parts = String(sourceFile || '').split('/');
  if (parts[0] === 'Memoire' && parts[1] === '_wiki') {
    return parts[2] || 'autres';
  }
  if (parts[0] === 'CodeAcademie') {
    return parts[1] || 'autres';
  }
  return parts[0] || 'autres';
}

// Même dérivation, en SQL, pour le GROUP BY du tableau de bord.
export const THEME_SQL = `
  CASE
    WHEN source_file LIKE 'Memoire/_wiki/%' THEN split_part(replace(source_file, 'Memoire/_wiki/', ''), '/', 1)
    WHEN source_file LIKE 'CodeAcademie/%' THEN split_part(source_file, '/', 2)
    ELSE split_part(source_file, '/', 1)
  END
`;
