# Dependencias alojadas con la app (B9)

| Archivo | Paquete | Versión | Origen | sha256 | Bytes |
|---|---|---|---|---|---|
| `supabase-js-2.119.0.js` | `@supabase/supabase-js` | 2.119.0 (publicada el 4-nov-2026) | npm, `dist/umd/supabase.js` del paquete | `a867edbcfb029370aeec7223dd6180b560b621fbe3bc64c6584fb0369d1b7bce` | 219856 |

- Licencia del paquete: `supabase-js-2.119.0.LICENSE` (MIT).
- SRI equivalente, por si algún día se vuelve a una CDN: `sha384-uteMfOloLDGt042uDz+xHGF3ym63/WQ6rFq7murQRG8Ih7QrXGEGNtWd8688sb4O`.
- Es el mismo archivo, byte a byte, con el que corren todas las pruebas de pantalla desde noviembre (`env/v21`).

**Por qué alojarlo aquí y no en jsdelivr:**
1. La app no depende de un tercero para iniciar sesión.
2. La versión no cambia sola: antes, `@2` traía la última versión publicada.
3. El navegador del usuario no envía su IP a otro proveedor (D12).

**Cómo actualizarlo:**
1. Bajar el paquete con `npm pack @supabase/supabase-js@<versión>`.
2. Copiar `package/dist/umd/supabase.js` como `supabase-js-<versión>.js` y cambiar el `<script>` de `app/index.html`.
3. Actualizar esta tabla y `supabase/verificacion/dependencias/verificar_dependencias.sh`.
4. Correr la regresión completa de pantallas.

**Edge Functions:** importan la misma versión exacta, `npm:@supabase/supabase-js@2.119.0`.
