# Notes de refactoring

## Démarche

1. **Filet de sécurité d'abord** : avant de toucher au code de production, j'ai écrit des
   tests de caractérisation sur `POST /orders/:orderId/processOrder` qui figent le
   comportement actuel (stock et délai persistés, notifications envoyées) pour chaque cas
   métier. L'heure système est figée pour que les règles basées sur les dates soient
   déterministes.
2. **Petits pas** : chaque commit porte une seule intention et garde toute la suite au vert
   (`pnpm test`, `xo`, `tsc`). Les tests de caractérisation n'ont jamais été modifiés
   pendant le refactoring, ce qui prouve l'absence de régression.
3. **Changements de comportement explicites** : le seul changement fonctionnel est isolé
   dans son propre commit `fix:`, écrit en TDD (test rouge, puis implémentation).

## Architecture

```
src/
├── domain/                      Règles métier pures, sans framework ni I/O
│   ├── product.ts               Modèle Product et types de produits connus
│   └── product-ordering.ts      orderProduct(product, now) -> produit mis à jour + notification
├── services/                    Couche application
│   ├── *.port.ts                Ports : notifications, horloge, repositories produit/commande
│   └── impl/
│       ├── order.service.ts     Use case : traiter une commande (OrderNotFoundError)
│       ├── product.service.ts   Applique la décision du domaine : persistance + notification
│       └── system-clock.ts
├── db/                          Infrastructure (Drizzle / SQLite)
│   ├── repositories/            Implémentations des ports
│   └── mappers/                 Conversion ligne <-> domaine (null <-> undefined)
└── controllers/                 HTTP uniquement : lecture des paramètres, appel du use case, mapping des erreurs
```

- **SRP** : le contrôleur gère le HTTP, `OrderService` orchestre, `ProductService` applique
  les effets de bord, le domaine décide.
- **Une règle par type de produit** (`NORMAL`, `SEASONAL`, `EXPIRABLE`) via une table de
  correspondance au lieu d'un `switch` : ajouter un type revient à ajouter une fonction.
- **Inversion de dépendances** : les services dépendent de ports ; Drizzle et `new Date()`
  sont injectés via le conteneur Awilix, le code métier est donc testable sans base de données.

## Tests

| Niveau | Fichier | Ce qui est couvert |
|---|---|---|
| Unitaire (pur) | `domain/product-ordering.spec.ts` | Toutes les règles métier et cas limites (17 tests, ~20 ms) |
| Unitaire | `services/impl/order.service.spec.ts` | Orchestration du use case avec des mocks |
| Unitaire | `services/impl/product.service.spec.ts` | Persistance et choix de la notification |
| Intégration | `controllers/my-controller.integration.spec.ts` | Caractérisation de l'endpoint HTTP de bout en bout |

## Changements de comportement

- **Commande inconnue** : provoquait un crash (`TypeError`, HTTP 500) ; renvoie maintenant
  `404 {"message": "Order <id> not found"}`.

## Comportements historiques conservés volontairement (à valider avec le métier)

Ces comportements semblent surprenants mais font partie du comportement actuel en
production : ils sont donc conservés et documentés par des tests.

- Un produit `EXPIRABLE` **en rupture mais non expiré** déclenche une notification
  d'*expiration*.
- Un produit `SEASONAL` dont la **saison n'a pas commencé** déclenche une notification de
  rupture mais **garde son stock**, alors qu'une saison terminée le vide.
- Les bornes de saison sont **exclusives** : commander exactement au début de la saison
  annonce un délai au lieu de vendre.
- Un produit `NORMAL` en rupture avec `leadTime = 0` est ignoré sans notification.
- Les produits de type inconnu sont ignorés.

Données invalides (pas d'impact attendu en production) : un produit `SEASONAL` sans dates
de saison est traité comme hors saison ; un produit `EXPIRABLE` sans date d'expiration est
traité comme expiré, sans notification (le port de notification exige une date).

## Code mort supprimé

- La branche « décrémenter le stock » de `handleExpiredProduct` était inatteignable.
- `notifyDelay` réaffectait `leadTime` à lui-même.
- Variable `ids` inutilisée et `console.log` de debug dans le contrôleur.

## Problèmes connus (hors périmètre)

- `pnpm drizzle:push` (utilisé par `pnpm dev`) échoue avec la configuration fournie ; les
  tests utilisent `drizzle-kit push --schema=... --dialect=sqlite` à la place. Pour lancer
  en local après avoir créé la base : `npx cross-env CONFIG_PATH=.env.dev tsx watch src/main.ts`.
- Les tests d'intégration recréent la base avant chaque test (~3 s par test).

## Pistes avec plus de temps

- Modéliser les produits en union discriminée (`SeasonalProduct` avec dates de saison
  obligatoires, etc.) validée à la frontière de persistance, et contraindre `type` en base.
- Traiter une commande dans une transaction (aujourd'hui une mise à jour par produit).
- Ne persister que les produits réellement modifiés.
- Clarifier les comportements historiques ci-dessus avec le métier, puis les corriger en TDD.
- Renommer `my-controller.ts` en `order.controller.ts` ; déplacer le mapping des erreurs
  dans un error handler Fastify si d'autres routes apparaissent.
- Mutation testing (Stryker) pour mesurer la qualité des tests ; CI exécutant lint, typage et tests.
