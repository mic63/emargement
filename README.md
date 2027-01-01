# Émargement

Application web installable qui remplace la feuille d'émargement papier. L'application est dans `docs/` : pas de dépendance, pas de compilation, pas de serveur de données.

Les prénoms et les heures restent dans le stockage local du téléphone. L'hébergement ne contient que le code.

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'application (en `https://`) dans Safari.
2. Toucher Partager, puis « Sur l'écran d'accueil ».
3. Ouvrir Émargement depuis son icône, puis saisir les prénoms.

Elle fonctionne ensuite sans connexion. Supprimer l'icône efface les données : utiliser « Sauvegarder » dans l'onglet Enfants de temps en temps.

## Développer

- Lancer : `python -m http.server 8123 --directory docs`, puis ouvrir http://localhost:8123
- Tester : `node --test tests/core.test.mjs`
- À chaque mise en ligne, changer `VERSION` dans `docs/sw.js`, sinon le téléphone garde l'ancienne version.

Ne pas publier les PDF remplis ni les sauvegardes : ils contiennent les prénoms des enfants (`.gitignore` les exclut).
