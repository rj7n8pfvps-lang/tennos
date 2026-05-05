# 🎾 Tennis Score App

Marcador de tenis en vivo con análisis de saque. Funciona como app en iPhone.

---

## Cómo subir a Vercel (paso a paso)

### 1. Subir a GitHub

1. Andá a [github.com](https://github.com) e iniciá sesión
2. Click en **"New repository"** (botón verde)
3. Nombre: `tennis-score-app`
4. Dejalo en **Public** y click **"Create repository"**
5. En tu computadora, abrí la Terminal y corré:

```bash
cd tennis-app
git init
git add .
git commit -m "Tennis Score App"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/tennis-score-app.git
git push -u origin main
```

> Reemplazá `TU_USUARIO` con tu usuario de GitHub

---

### 2. Deployar en Vercel

1. Andá a [vercel.com](https://vercel.com) y click **"Sign up with GitHub"**
2. Click **"Add New Project"**
3. Buscá `tennis-score-app` y click **"Import"**
4. No toques nada — Vercel detecta Next.js solo
5. Click **"Deploy"** y esperá ~1 minuto
6. Te da una URL tipo `tennis-score-app.vercel.app` ✅

---

### 3. Instalar en iPhone como app

1. Abrí Safari en tu iPhone (tiene que ser Safari, no Chrome)
2. Entrá a tu URL de Vercel
3. Tocá el botón **compartir** (cuadrado con flecha ↑)
4. Scroll hacia abajo → **"Agregar a pantalla de inicio"**
5. Poné el nombre que quieras → **"Agregar"**

¡Listo! Aparece en tu pantalla de inicio como cualquier app 🎾

---

## Desarrollo local (opcional)

```bash
npm install
npm run dev
```

Abrí [http://localhost:3000](http://localhost:3000)
