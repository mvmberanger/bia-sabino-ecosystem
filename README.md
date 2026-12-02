# Bia Sabino — Coming Soon
Página temporária responsiva. As duas imagens oficiais foram preservadas sem alteração.

## Executar
Node.js 20+; sem dependências externas.

```sh
npm start
npm test
```

A aplicação usa `PORT` do ambiente ou 3000 localmente. Para publicação Node.js, configure `server.js` como arquivo de entrada e `npm start` como comando de inicialização, conforme opções da hospedagem. Se a hospedagem for estática, publique somente a pasta `public/`.

Não inclui webhook, autenticação, banco de dados, checkout ou área de membros. Nenhuma credencial é necessária nesta fase. As rotas não implementadas retornam 404.
