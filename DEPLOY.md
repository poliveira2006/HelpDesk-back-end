# Deploy gratuito — Render (API) + Supabase (banco) + Vercel (frontend)

Arquitetura final:

```
Navegador ──HTTPS──> Vercel (React/Vite estático)
                          │  VITE_API_URL
                          ▼
                     Render (Fastify) ──TLS──> Supabase (PostgreSQL)
                          │
                          └──HTTPS──> Resend (e-mail de recuperação)
```

| Serviço | Plano | Limite principal |
|---|---|---|
| Render Web Service | Free | 512 MB, dorme após 15 min sem tráfego |
| Supabase | Free | 500 MB, pausa após ~7 dias sem uso |
| Vercel | Hobby | 100 GB de banda/mês |
| Resend | Free | 3.000 e-mails/mês (100/dia) |

> Free tier serve para portfólio/homologação. Para uso institucional 24/7 com SLA,
> troque o Render pelo plano Starter (~US$ 7/mês) ou use uma VM Oracle Always Free.
> Veja “Limitações” no fim.

> **Não tem domínio? Não precisa.** O caminho mais rápido e 100% grátis é usar os
> endereços que Render e Vercel dão (`*.onrender.com` e `*.vercel.app`). Domínio
> próprio é opcional e pode ser adicionado depois (seção 7), sem refazer o deploy.

---

## 1. Banco — Supabase

1. Crie o projeto em <https://supabase.com> (guarde a senha do banco).
2. Project Settings → Database → **Connection string** → aba **Session pooler**
   (porta **5432**). Use 5432 porque a API é um processo longo (pool persistente);
   a 6543 (transaction pooler) é para ambientes serverless.
3. Baixe a **CA do projeto** (Database → SSL Configuration) para um arquivo fora
   do repositório, por exemplo `C:\certs\supabase-ca.pem`.
4. Aplique o schema e as migrações com a conta operacional:

   ```powershell
   $env:MIGRATION_DATABASE_URL="postgresql://postgres.SEU_REF:SUA_SENHA@...:5432/postgres"
   $env:DB_SSL="true"
   $env:DB_SSL_CA="C:\certs\supabase-ca.pem"
   npm run db:migrate
   ```

   Em banco novo, o runner aplica `database/schema.sql` como baseline e depois
   as migrações numeradas. Em banco existente, aplica só o que falta.
5. Crie a conta runtime de menor privilégio:

   ```powershell
   $env:DB_APP_USER="helpdesk_app"
   $env:DB_APP_PASSWORD="uma-senha-forte-e-unica"
   npm run db:setup-runtime-role
   ```

   A API usa essa conta em `DATABASE_URL`; a conta `postgres` fica só para
   migrações/operação.
6. Ative o keep-alive do projeto: o banco free pausa após ~7 dias sem atividade
   (basta abrir o painel para reativar).

## 2. API — Render

### Opção A (recomendada): Blueprint

1. Suba este repositório no GitHub (o `render.yaml` já está pronto).
2. Render → **New → Blueprint** → selecione o repositório.
3. O Render cria o serviço `helpdesk-api` e pede os valores `sync: false`.

### Opção B: manual

New → **Web Service** → repositório → configurações:

| Campo | Valor |
|---|---|
| Runtime | Node |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Health Check Path | `/health` |
| Instance Type | Free |

### Variáveis de ambiente

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `JWT_SECRET` | segredo de 48+ bytes (o Blueprint gera sozinho) |
| `DATABASE_URL` | Session pooler do Supabase (porta 5432) com a conta **runtime** |
| `DB_SSL` | `true` |
| `DB_SSL_CA` | caminho do arquivo da CA do Supabase no Render (ou `system`) |
| `RATE_LIMIT_REDIS_URL` | Redis compartilhado se houver mais de uma instância |
| `APP_URL` | `https://SEU-FRONT.vercel.app` |
| `CORS_ORIGIN` | `https://SEU-FRONT.vercel.app` (separa por vírgula se precisar de mais de uma) |
| `TRUST_PROXY` | `1` (Render fica atrás de um proxy) |
| `RESEND_API_KEY` | chave do Resend (seção 4) |
| `MAIL_FROM` | `HelpDesk <onboarding@resend.dev>` (ou seu domínio verificado) |

Gerar o segredo localmente, se necessário:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Depois do deploy, valide:

```powershell
curl.exe https://SUA-API.onrender.com/health   # -> {"ok":true,"db":true}
```

`/health` consulta o banco (`select 1`); `/health/live` responde sem banco. O
health check do Render usa `/health`, então ele só fica verde quando a API e o
Supabase estão respondendo — e o ping também mantém o projeto free ativo.

> Guia detalhado de Supabase: [docs/SUPABASE.md](docs/SUPABASE.md).
> Guia de Docker local: [docs/DOCKER.md](docs/DOCKER.md).

E confira as variáveis de produção (Render → Shell):

```bash
npm run deploy:check
```

O script testa conexão com o banco, HTTPS nas URLs, segredo JWT, CORS e provedor
de e-mail — apontando exatamente o que está faltando.

### Criar o primeiro admin

Execute de uma máquina operacional confiável, usando
`MIGRATION_DATABASE_URL` no `.env` local. O comando prefere essa conexão à
`DATABASE_URL`, que deve permanecer restrita à API:

```powershell
$env:MIGRATION_DATABASE_URL="postgresql://operador:...@host:5432/banco"
npm run create-user -- "Seu Nome" voce@dominio.com SenhaForte123 admin "Estagiário"
```

> Cuidado: isso grava no banco de produção. Use senha forte e não versione nem
> compartilhe o `.env`. Não configure a credencial operacional no processo da API.

## 3. Frontend — Vercel

1. Vercel → **Add New → Project** → importe o repositório do frontend.
2. Framework: **Vite** (detectado) · Build: `npm run build` · Output: `dist`.
3. Environment Variables (Production **e** Preview):
   `VITE_API_URL = https://SUA-API.onrender.com`
4. **Faça o redeploy depois de salvar a variável** — o Vite injeta o valor em
   tempo de build; mudar depois sem rebuild não tem efeito.
5. Volte ao Render e ajuste `APP_URL` e `CORS_ORIGIN` com a URL final da Vercel;
   o serviço reinicia sozinho ao salvar.

O roteamento do app é por hash (`/#/...`), então não é preciso configurar
rewrites de SPA. Cloudflare Pages é uma alternativa grátis com banda ilimitada
(Build `npm run build`, output `dist`).

## 4. E-mail — Resend (obrigatório no free do Render)

O plano free do Render **bloqueia SMTP de saída** (portas 25/465/587), então a
recuperação de senha via nodemailer falharia. O código agora usa a API HTTP do
Resend quando `RESEND_API_KEY` existe (e mantém SMTP como fallback local).

1. Crie a conta em <https://resend.com> e gere uma **API Key**.
2. Sem domínio próprio, use `MAIL_FROM="HelpDesk <onboarding@resend.dev>"`.
   Nesse modo o Resend **só entrega para o e-mail dono da conta** — suficiente
   para testar. Para enviar a qualquer destinatário, verifique um domínio
   (Registros DNS) e use, por exemplo, `HelpDesk <no-reply@seudominio.com>`.
3. Teste em produção: “Esqueci minha senha” → o log do Render mostra erro claro
   se a chave estiver inválida.

## 5. Ajustes já aplicados no código

- `src/plugins/db.js`: TLS do PostgreSQL com `rejectUnauthorized: true` e CA
  configurável em `DB_SSL_CA`; `DB_SSL=false` é recusado em produção.
- `src/plugins/auth.js`: valida `token_version`, `ativo` e perfil atuais no
  banco a cada requisição autenticada.
- `src/modules/auth/repository.js`: reset de senha atômico e reemissão de link
  invalidando os anteriores.
- `src/plugins/limits.js`: rate limit por IP e por usuário, com Redis opcional.
- `src/app.js`: `TRUST_PROXY=1` por padrão em produção (apenas o proxy real).
- `scripts/migrate.js`: migrações SQL numeradas com `schema_migrations`.
- `scripts/seed-demo.js`: bloqueado quando `NODE_ENV=production`.
- `scripts/create-user.js`: perfil obrigatório.
- `render.yaml`: Blueprint com build `npm ci --omit=dev` e variáveis de TLS.
- `.env.example` atualizado.

## 6. Testes pós-deploy

```powershell
# 1) saúde
curl.exe https://SUA-API.onrender.com/health

# 2) CORS (deve voltar o header access-control-allow-origin)
curl.exe -i -X OPTIONS https://SUA-API.onrender.com/api/v1/auth/login `
  -H "Origin: https://SEU-FRONT.vercel.app" `
  -H "Access-Control-Request-Method: POST"

# 3) login pela interface publicada
```

Checklist:

- [ ] `npm run db:migrate` aplicou o baseline e as migrações
- [ ] `npm run db:setup-runtime-role` criou a conta de menor privilégio
- [ ] `DATABASE_URL` usa a conta runtime; `MIGRATION_DATABASE_URL` não está no Render
- [ ] `DB_SSL=true` e `DB_SSL_CA` apontam para a CA correta
- [ ] `/health` responde `{"ok":true,"db":true}` com HTTPS
- [ ] login funciona no frontend publicado
- [ ] “Esqueci minha senha” gera e-mail (Resend) e o link abre o frontend
- [ ] troca de senha autenticada encerra a sessão e exige novo login
- [ ] `CORS_ORIGIN` contém exatamente a URL do frontend (sem barra no fim)
- [ ] nenhuma conta demo está ativa (`npm run disable-demo-users` se necessário)
- [ ] `RATE_LIMIT_REDIS_URL` configurado se houver mais de uma instância
- [ ] nenhum `.env` foi commitado

## 7. Domínio próprio

Custo: apenas o domínio (~R$ 40/ano no `.com.br`). Hospedagem e HTTPS continuam grátis.

### 7.1 Comprar o domínio

| Onde | Quando usar |
|---|---|
| [Registro.br](https://registro.br) | `.com.br` — precisa de CPF/CNPJ, pagamento em reais |
| [Cloudflare Registrar](https://cloudflare.com/products/registrar/) | domínios internacionais a preço de custo |
| Porkbun / Namecheap | alternativa internacional |

Evite “domínio grátis”: a Freenom encerrou as atividades e subdomínios gratuitos
não permitem apontar DNS para Vercel/Render.

### 7.2 Escolha os nomes antes de mexer no DNS

| Nome | Aponta para | Papel |
|---|---|---|
| `helpdesk.seudominio.com` | Vercel | frontend |
| `api.seudominio.com` | Render | API |
| `seudominio.com` / `www` | redireciona | endereço “bonito” |

Use **subdomínios diferentes** para frontend e API: cada host emite o próprio
certificado e o CORS fica explícito (`https://helpdesk...` → `https://api...`).
Não é necessário (nem recomendado) colocar a API em um caminho do frontend.

### 7.3 Ordem segura (sem derrubar o que já funciona)

1. Crie os registros DNS (nada muda ainda, os hostnames antigos continuam no ar).
2. Adicione o domínio na **Vercel** e espere o status “Valid Configuration”.
3. Troque `VITE_API_URL` na Vercel e **faça redeploy**.
4. Troque `APP_URL` e `CORS_ORIGIN` no **Render**.
5. Teste tudo e só então divulgue o endereço novo.

### 7.4 Frontend na Vercel

1. Project → **Settings → Domains → Add** → `helpdesk.seudominio.com`.
2. A Vercel mostra o alvo; crie no seu provedor de DNS:

| Tipo | Nome | Valor |
|---|---|---|
| CNAME | `helpdesk` | `cname.vercel-dns.com` |

3. Para o domínio raiz (`seudominio.com`), a Vercel fornece um registro **A**
   (`76.76.21.21`) ou pede para usar os nameservers dela. Para `www`, use CNAME
   para `cname.vercel-dns.com`; a Vercel redireciona `www` ↔ raiz se você
   cadastrar os dois.
4. O certificado TLS é emitido automaticamente após o DNS propagar.

> Registro.br não aceita CNAME na raiz (limitação do próprio DNS). Por isso o
> caminho mais simples é usar `helpdesk` como subdomínio e deixar a raiz como
> redirecionamento na Vercel.

### 7.5 API no Render

1. Service → **Settings → Custom Domains → Add** → `api.seudominio.com`.
2. O Render informa o alvo; crie no DNS:

| Tipo | Nome | Valor |
|---|---|---|
| CNAME | `api` | `SEU-SERVICO.onrender.com` |

3. O Render emite o certificado Let's Encrypt sozinho assim que o CNAME resolver.
   Domínio próprio está disponível inclusive no plano free.

### 7.6 Se usar Cloudflare como DNS (opcional)

Ao migrar os nameservers para a Cloudflare, deixe os registros em **DNS only**
(nuvem cinza) na primeira configuração. Com o proxy laranja ligado, coloque o
SSL em **Full (strict)** e teste login/renovação de token; o modo “Flexible”
causa loop de redirecionamento. Para começar, DNS only evita quase todos os
problemas.

### 7.7 Atualizar as variáveis (senão o frontend quebra)

| Onde | Variável | Valor |
|---|---|---|
| Render | `APP_URL` | `https://helpdesk.seudominio.com` |
| Render | `CORS_ORIGIN` | `https://helpdesk.seudominio.com` |
| Vercel | `VITE_API_URL` | `https://api.seudominio.com` |

- `CORS_ORIGIN` aceita lista separada por vírgula: se usar raiz **e** `www`,
  inclua as duas (`https://seudominio.com,https://www.seudominio.com`).
- Nunca coloque barra no fim (`https://site.com/` ≠ `https://site.com`).
- `VITE_API_URL` é gravada no bundle: mudar sem redeploy não tem efeito.
- `APP_URL` é usada no link do e-mail de recuperação de senha — se esquecer,
  o e-mail manda o usuário para a URL antiga.

### 7.8 Verificar

```powershell
# DNS propagou? (pode levar de 5 min a 24 h)
Resolve-DnsName api.seudominio.com
Resolve-DnsName helpdesk.seudominio.com

# HTTPS e certificado válidos
curl.exe -I https://api.seudominio.com/health
curl.exe -I https://helpdesk.seudominio.com
```

Use <https://dnschecker.org> para ver a propagação global e
<https://www.ssllabs.com/ssltest/> para conferir a nota do certificado.

### 7.9 E-mail no domínio próprio (Resend)

Para enviar de `no-reply@seudominio.com`:

1. Resend → **Domains → Add Domain** → `seudominio.com`.
2. Copie **exatamente** os registros exibidos (normalmente MX, TXT de SPF e TXT
   de DKIM — o Resend usa o subdomínio `send.seudominio.com` para retorno).
3. Recomendado: TXT `_dmarc` = `v=DMARC1; p=none;` para começar a monitorar.
4. Espere a verificação e troque no Render:
   `MAIL_FROM="HelpDesk <no-reply@seudominio.com>"`.
5. Teste em <https://www.mail-tester.com> (nota 9–10) e confira a pasta de spam.

> Atenção: se o domínio já recebe e-mail (Google Workspace, Microsoft 365),
> não sobrescreva os MX da raiz. Os registros do Resend ficam no subdomínio
> `send`, justamente para não conflitar.

## 8. Limitações do grátis e como conviver

| Sintoma | Causa | Mitigação |
|---|---|---|
| Primeira requisição leva 30–60 s | Render dorme após 15 min | ping em `/health` a cada 10 min (cron-job.org, UptimeRobot) |
| API “acorda” mas banco não responde | Supabase pausado | abra o painel do Supabase |
| E-mail não chega | sem domínio verificado no Resend | verifique o domínio ou use `onboarding@resend.dev` |
| 429 em testes de login | rate limit 20/15 min | espere a janela; em teste use outra origem |

O repositório já inclui `.github/workflows/keepalive.yml`: em
**Settings → Secrets and variables → Actions → Variables**, crie `API_URL`
com `https://seu-servico.onrender.com`. O GitHub Actions pinga `/health` a cada
10 min (grátis em repositório público), reduzindo o cold start.

Ping 24/7 consome ~730 das 750 h/mês do free — cabe, mas sem folga. O Render
também pode reiniciar o serviço a qualquer momento (deploy, manutenção).

## 9. Alternativas

- **Oracle Cloud Always Free**: VM ARM sempre ligada (4 OCPU/24 GB), grátis, mas
  exige cartão e administração de Docker/Nginx/Caddy/HTTPS.
- **Koyeb**: free com limites, sem Blueprint tão simples.
- **Railway**: não tem free real (trial de US$ 5).
- **Fly.io**: pago para contas novas.
- **Vercel Functions**: exigiria adaptar o Fastify, sem pool persistente e com
  timeout curto — menos indicado para esta API.
