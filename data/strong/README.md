# Index Strong de Koinonia

Les 66 fichiers par livre contiennent les occurrences numériques par chapitre, puis par verset (indice = numéro − 1). Une clé comme `pdv4` remplace la clé `4` pour le découpage de la PDV. Les numéros restent distincts entre les deux Testaments (H et G). Le lecteur charge les données du livre à la demande. Aucun appel réseau.

## Provenance et attribution

- Les références, numéros et équivalents de travail anglais proviennent des [tables Berean Standard Bible](https://bereanbible.com/bsb_tables.xlsx), domaine public, colonnes D, K, L, M et S de la feuille XML 5. Les fichiers par livre ne contiennent aucun texte de traduction.
- James Strong, dictionnaires grec (1890) et hébreu (1894). Adaptation des données JSON [Open Scriptures](https://github.com/openscriptures/strongs), © 2009–2010 Open Scriptures, CC BY-SA. Texte grec préparé par Ulrik Petersen. Données hébraïques de David Instone-Brewer, corrections et translittérations de David Troidl. Sources [hébreu](https://raw.githubusercontent.com/openscriptures/strongs/master/hebrew/strongs-hebrew-dictionary.js) et [grec](https://raw.githubusercontent.com/openscriptures/strongs/master/greek/strongs-greek-dictionary.js).
- Les adaptations lexicales H.json et G.json sont distribuées sous [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). Les champs ont été sélectionnés, compactés et réordonnés (lemme, translittération, définition anglaise, rendus KJV, références extraites de la dérivation). Les gloses françaises ajoutées dans le lecteur sont des explications courtes et partielles.

## Méthode et limites

Les index H-fr, H-en, G-fr et G-en sont des suggestions automatiques calculées sur les corpus de l’application, pas des annotations éditoriales de ces traductions. Ils combinent une fréquence de cooccurrence élevée et une marge sur le deuxième candidat. Le lecteur vérifie aussi la présence et le nombre d’occurrences du code dans le verset de référence. Quelques équivalents sont explicites dans lib/bible-strong.ts. Un numéro peut se rapporter à un groupe de mots. Les homonymes, paraphrases, variantes textuelles et versets regroupés peuvent encore créer des lacunes ou des décalages. Le lien sous le verset donne la liste de référence distincte, sans inventer de position dans la traduction. Les titres de psaumes séparés et versets sans entrée BSB restent sans annotation. Les numéros de morphologie ne sont pas des entrées Strong.

## Régénération depuis la racine du dépôt

Avec Python 3.10 ou supérieur, télécharger les trois sources ci-dessus puis lancer

```sh
python3 scripts/build-strong.py bsb_tables.xlsx strongs-hebrew-dictionary.js strongs-greek-dictionary.js
npm run test:bible
```

Empreintes SHA-256 des sources utilisées, dans le même ordre

```
4763b1fa530c9f69ace032ee5b1bdbfe6e471b889fdcf00e1c1de9d8cc09cf3d
5ce6aeed551c709f49bcfa341cadf2f34bc7599b85d9de9e6ac2ecbf60fc3739
7624ee738ae47e80f1a352223e28a26d011c9cd4898822cee52f47a010c04efd
```
