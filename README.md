# Mazzio

PWA para guardar recetas de cocina. Los ingredientes se ajustan a las raciones y se pueden convertir entre unidades métricas y US. Sin build ni dependencias: JavaScript con módulos, CSS puro y fuentes e iconos propios.

## Cómo funciona

- Sin cuenta, las recetas se guardan en este dispositivo (`localStorage`, clave `recetas:mine`).
- Con cuenta se ve el feed, se guardan recetas de otras personas como copia propia y todo queda en la nube.
- Al iniciar sesión se ofrece subir las recetas que había en el dispositivo.
- Con cuenta, la app guarda en el dispositivo una copia de tu recetario, de la primera página del feed y de las últimas recetas abiertas. Las pantallas abren al instante y se pueden leer sin conexión. La copia se revisa en segundo plano y se borra al cerrar sesión.
- Las fotos se guardan al verlas por primera vez, hasta 150. Crear, editar o borrar recetas necesita conexión.
- Se importa desde archivos Markdown o desde el enlace de una receta (solo con cuenta) y se exporta a Markdown.

## Configuración

En `js/config.js`:

- `API_BASE_URL`: dirección del backend `mazzio-backend`.
- `SUPABASE_URL` y `SUPABASE_ANON_KEY`: claves públicas del proyecto de Supabase. La clave `service_role` no va nunca aquí.

En Supabase Auth hay que añadir la dirección donde se publica la app a las URL de redirección, para que funcionen el correo de confirmación, la recuperación de contraseña y Google.

## Desarrollo

```bash
npm test
python3 -m http.server 4173
```

La versión está en `js/config.js` y debe coincidir con `CACHE_NAME` de `sw.js` (hay una prueba que lo comprueba). La lista de archivos de `sw.js` también se valida en las pruebas.
