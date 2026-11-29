# Enquesta del sou docent amb Google Apps Script

Google Apps Script desa l’import i el codi aleatori del navegador a les propietats privades del projecte. Després de votar, el servei retorna el recompte i la mitjana globals. El lector participa des de L’Ardit i pot fer-ho sense iniciar sessió.

## Activació

1. Obre el projecte d’Apps Script de l’enquesta. Copia el contingut de `Code.gs` a l’editor i afegeix-hi el fitxer HTML `Enquesta` amb el contingut d’`Enquesta.html`.
2. Crea un desplegament de tipus **Aplicació web**. Tria **Executa com a mi** i dona accés a **Qualsevol persona**, inclosos lectors sense compte. Alguns comptes de feina o institucionals restringeixen els desplegaments anònims.
3. Configura l’adreça acabada en `/exec` al formulari de l’article. Fes les proves amb vots de mostra en un projecte separat. Comprova el formulari incrustat amb un navegador que tingui la sessió de Google tancada.

El codi del navegador evita repetir un vot amb el mateix identificador. Aquest identificador es pot restablir esborrant les dades del navegador. Les propietats són adequades per a una enquesta petita i Google aplica [quotes d’execució i emmagatzematge](https://developers.google.com/apps-script/guides/services/quotas).

## Comprovació local

```sh
node --test services/enquesta-sou/google/Code.test.mjs
```

La prova simula els serveis de Google i comprova el contracte i el recompte. El desplegament amb accés anònim s’ha de verificar al navegador.
