# Transjap Controle

Aplicação de gestão operacional de frota. O projeto organiza equipamentos, horímetros, manutenção, tarefas e indicadores de produção e consumo.

## Arquitetura

- Interface e rotas em TypeScript, React e TanStack Start, com Vite.
- Persistência da aplicação web em Cloudflare D1, com migrations do Drizzle.
- Empacotamento móvel para Android e iOS via Capacitor.

## Desenvolvimento local

Com Node.js e npm instalados, usando um banco D1 local de desenvolvimento:

```bash
npm ci
npm run db:migrate:local
npm run dev
```

Use dados sintéticos no banco local. O comando `npm run lint` verifica a qualidade do código e `npm run build` gera o pacote da aplicação web.

## Documentação

- [Android](docs/android-play-store.md)
- [iOS](docs/ios-appstore.md)
- [Notificações web](docs/web-push.md)
- [Validação manual da visibilidade de tarefas](docs/task-visibility-manual-tests.md)
