# @adesso-se/name

Basic git template to publish npm packages into the @adesso namespace.

1. Checkout

2. Replace "name" inside package.json, add author, update README
3. Add NPM_AUTH_TOKEN to the action environment
4. Publish initial version
5. Remove NPM_AUTH_TOKEN and reference in publish.yml action