# Aprendizados

## Deploy (semana 4, parte 4)

- **`migrate dev` × `migrate deploy`:** o `dev` é para o computador (cria migrations e pode pedir para apagar o banco). O `deploy` só aplica as que faltam: é o único que pode rodar em produção.
- **Dependência que estava na imagem por acaso:** o `prisma` era `devDependency`, mas ia para a imagem final mesmo com `npm ci --omit=dev`, por ser dependência opcional do `@prisma/client`. Como a API passou a precisar dele em produção, virou `dependency`. O preço é o tamanho: a imagem tem cerca de 290 MB comprimida.
- **PID 1 e SIGTERM:** dentro do container, o Node é o processo 1 e ignora o SIGTERM se ninguém o tratar. O `docker stop` esperava o prazo e matava o processo (código 137). Com o tratador, sai com código 0. O `exec` no `CMD` faz o Node substituir o `sh`; sem ele, o sinal pararia no `sh`.
- **`sslmode`:** no `pg` 8, `require` já confere o certificado, mas o próprio pacote avisa que isso vai mudar na próxima versão. `verify-full` diz a intenção de forma explícita.
- **Variável de build × de execução:** as da API são lidas quando ela roda. As `VITE_*` são gravadas no JavaScript durante o build: ficam públicas, e mudar exige novo deploy.
- **SPA e 404 ao recarregar:** `/agenda` não é um arquivo, só existe no React Router. O servidor precisa devolver o `index.html` para qualquer rota (o `rewrites` do `vercel.json`).
- **Esconder não é proteger:** tirar o link de cadastro da tela é experiência de uso; quem impede o cadastro na demo é o 403 da API.
