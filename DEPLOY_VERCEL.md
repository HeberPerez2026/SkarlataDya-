# Guía de Publicación: GitHub + Vercel + www.skarlatadya.com.ar

## 1. Subir el proyecto a GitHub
1. Creá un repositorio nuevo en GitHub (por ejemplo `skarlatadya-web`).
2. En la carpeta raíz del proyecto ejecutá:
   ```bash
   git init
   git add .
   git commit -m "Versión inicial Skarlata DyA"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/skarlatadya-web.git
   git push -u origin main
   ```

## 2. Desplegar en Vercel
1. Ingresá a **vercel.com** con tu cuenta de GitHub y hacé clic en **Add New → Project**.
2. Seleccioná el repositorio `skarlatadya-web`.
3. Vercel detectará automáticamente la configuración de `vercel.json` (`Framework: Vite`, `Build Command: npm run build`, `Output Directory: dist`) y desplegará la función serverless `/api/index` para Mercado Pago OAuth.
4. Hacé clic en **Deploy**.

## 3. Conectar el dominio www.skarlatadya.com.ar
1. En el proyecto de Vercel entrá a **Settings → Domains**.
2. Agregá `www.skarlatadya.com.ar` y también `skarlatadya.com.ar` (con redirección a `www.skarlatadya.com.ar`).
3. En tu panel de **NIC Argentina (nic.ar)** o tu proveedor DNS, configurá los registros que te muestra Vercel:
   - **Registro `A` (para `@` / raíz `skarlatadya.com.ar`)**: apuntar a `76.76.21.21`
   - **Registro `CNAME` (para `www`)**: apuntar a `cname.vercel-dns.com`
4. Esperá la propagación DNS y verificá que el candado SSL aparezca como **Valid Configuration**.

## 4. Habilitar el dominio en Firebase Authentication (Paso obligatorio)
Para que el inicio de sesión con Google (clientes y Panel Admin) funcione en tu dominio propio:
1. Abrí **Firebase Console** → proyecto `api-yt-instructivos`.
2. Entrá a **Authentication → Settings → Authorized domains**.
3. Hacé clic en **Add domain** y agregá:
   - `www.skarlatadya.com.ar`
   - `skarlatadya.com.ar`
   - Tu URL `.vercel.app` asignada por Vercel (si querés probar antes del DNS).

## 5. Configurar Mercado Pago OAuth en Vercel
1. En Vercel entrá a **Project → Settings → Environment Variables** y asegurate de tener agregadas (para **Production**, **Preview** y **Development**):
   - `MERCADOPAGO_CLIENT_ID` (App ID / Client ID de tu app en Mercado Pago Developers)
   - `MERCADOPAGO_CLIENT_SECRET` (Client Secret de tu app en Mercado Pago Developers)
2. **Importante:** después de guardar o modificar variables de entorno en Vercel, entrá a **Deployments → ... → Redeploy** para que las funciones serverless `/api/*` tomen las nuevas variables.
3. En **Mercado Pago Developers → Tu aplicación → Redirect URI**, agregá:
   - `https://www.skarlatadya.com.ar/auth/mercadopago/callback`
4. Ingresá a **www.skarlatadya.com.ar** → **Panel Admin → Diseño y Sitio** y tocá **Conectar con Mercado Pago**.
