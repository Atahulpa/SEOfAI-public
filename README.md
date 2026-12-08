# SEOfAI

**Audit GEO open source** : voyez votre site comme les assistants IA le voient, et sachez quoi corriger pour être cité.

Vous utilisez **vos propres clés d'API** (ou un modèle local gratuit) : rien n'est envoyé à un serveur de SEOfAI, il n'y en a pas.

## Ce que fait l'outil

- **Audit en 31 points** : accès des robots d'IA (robots.txt, llms.txt, contenu lisible sans JavaScript), structure, contenu, signaux de confiance, score sur 100.
- **Cerveau IA au choix** pour lire le site et rédiger les conseils : LM Studio (local, gratuit), Gemini, OpenAI, OpenRouter ou toute API compatible OpenAI.
- **Questions réalistes par région**, modifiables.
- **Test sur Gemini** (avec votre clé) : les recherches Google que l'IA effectue pour répondre, les sources citées, et si votre site en fait partie.
- **« SEO augmenté »** : les recherches de l'IA que votre site ne couvre pas encore, pour savoir sur quelles requêtes travailler.
- Français et anglais, thème sombre et clair.

## Limites (honnêtes)

- Les réponses d'une API ne sont pas identiques à celles de l'application grand public : ce sont des tendances, pas des mesures exactes.
- Seul Gemini est branché pour les tests. D'autres IA peuvent être ajoutées dans `server/utils/probes.ts`.
- Projet personnel, pas un service commercial.

## Lancer en local

Il faut **Node.js 24** ou plus récent.

```bash
npm install
cp .env.example .env
npm run db:push
npm run dev
```

Ouvrir http://localhost:3000, puis **Réglages** pour choisir le cerveau IA et coller votre clé Gemini (gratuite sur [Google AI Studio](https://aistudio.google.com/apikey) quand elle est disponible dans votre pays). Pour LM Studio, démarrez son serveur local (`lms server start`, port 1234).

Les clés saisies dans Réglages restent dans votre base locale et ne sont jamais réaffichées.

## Technique

Nuxt 4, Nuxt UI (Tailwind v4), @nuxtjs/i18n, Prisma + SQLite, Zod, Cheerio.

```
app/      pages, composants, thème
server/   API, audit, cerveau IA, tests Gemini
i18n/     textes français et anglais
prisma/   schéma de la base
```

## Licence

[GNU AGPL v3](LICENSE). Vous pouvez utiliser, modifier et partager ce code ; si vous le proposez comme service en ligne, vous devez publier vos modifications sous la même licence.
