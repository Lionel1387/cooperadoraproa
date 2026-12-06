# Cooperadora PROA Rebeca Guber

Sitio de consulta de cuotas y administración conectado a Supabase. Las migraciones se encuentran en `supabase/migrations/`.

## Ejecutar la web localmente

No abras `index.html` con `file://`: usá VS Code Live Server u otro servidor estático. Para configurar una copia local:

```powershell
Copy-Item config.example.js config.js
```

Reemplazá los valores de `config.js` por los del proyecto. Ese archivo está ignorado por Git. La clave publishable está diseñada para el navegador; nunca uses ahí `service_role` ni una clave `secret`.

## Publicar en Vercel

`vercel.json` configura el build estático y cabeceras de seguridad. En el proyecto de Vercel, definí estas variables de entorno para Production, Preview y Development:

- `SUPABASE_URL`: URL HTTPS del proyecto Supabase.
- `SUPABASE_PUBLISHABLE_KEY`: clave publishable del proyecto.
- `PROA_CYCLE`: ciclo escolar, por ejemplo `2026`.

El build genera `dist/config.js` desde esas variables; no se versiona la configuración local ni se publica una clave `service_role`. La clave publishable generada sí será visible en el navegador, como es normal en Supabase; RLS debe proteger los datos.

## Terminar la configuración de Supabase

El esquema ya está aplicado en el proyecto `uokkwvrqbjhjxfbgdnmx`. Antes de probar los flujos:

1. En **Authentication → Users**, creá una cuenta de correo/contraseña para administración.
2. En **SQL Editor**, asignale el rol `admin`. Reemplazá el correo por el de esa cuenta:

   ```sql
   insert into public.profiles (user_id, role)
   select id, 'admin' from auth.users where email = '<correo-admin>'
   on conflict (user_id) do update set role = excluded.role;
   ```

3. En PowerShell, desde la raíz del proyecto, generá un secreto aleatorio para limitar consultas:

   ```powershell
   $rateLimitSecret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. Configurá `ALLOWED_ORIGINS` como una lista separada por comas con los orígenes permitidos. Usá el dominio de Vercel y, para probar localmente, el origen exacto de Live Server:

   ```powershell
   npx supabase@latest secrets set "ALLOWED_ORIGINS=https://cooperadoraproa.vercel.app,http://127.0.0.1:5500" "RATE_LIMIT_HASH_SECRET=$rateLimitSecret" --project-ref uokkwvrqbjhjxfbgdnmx
   ```

5. Desplegá `family-lookup` desde la carpeta del proyecto:

   ```powershell
   npx supabase@latest functions deploy family-lookup --project-ref uokkwvrqbjhjxfbgdnmx
   ```

6. Abrí la ruta administrativa privada `#/equipo-rbg` y autenticá una cuenta autorizada. Configurá el valor de la cuota y agregá alumnos. El botón **Código** genera un código familiar aleatorio; se muestra una sola vez. Si se pierde, generá otro para invalidar el anterior.

En el panel, **Exportar CSV** descarga el padrón del ciclo con los estados, importes y fechas de las cuotas. El formulario de alumnos ofrece años de 1° a 6°.

Para aplicar cambios de esquema pendientes en Supabase antes de usar la web actualizada, ejecutá desde PowerShell en la raíz:

```powershell
npx supabase@latest db push --remote --project-ref uokkwvrqbjhjxfbgdnmx
```

Dar de baja a un alumno lo oculta del padrón activo y conserva pagos y código familiar. Desde **Ver bajas** se puede reactivar o eliminar definitivamente; la eliminación borra también sus pagos y su código familiar y no se puede deshacer.

Cada entrada de `ALLOWED_ORIGINS` debe coincidir exactamente con el origen que muestra el navegador, sin rutas ni barras finales. Quitá el origen local de la lista al terminar las pruebas. `RATE_LIMIT_HASH_SECRET` y la clave `service_role` pertenecen solo a los secretos de Supabase Edge Functions; no los agregues a Vercel ni a GitHub.

## Seguridad

- La consulta familiar requiere DNI y código privado; el código se almacena como hash.
- Las tablas tienen RLS y las operaciones administrativas requieren sesión y rol `admin`.
- La Edge Function aplica límites de consultas y usa la service-role key solo del lado servidor.
- La URL administrativa no se muestra en la navegación, pero conocerla no da acceso: la autenticación y RLS son los controles de seguridad.
- Las consultas de datos usan el cliente Supabase y funciones RPC parametrizadas; no se construye SQL con datos ingresados por usuarios.
- Nunca incluyas una clave `service_role` o `secret` en archivos del sitio, el repositorio o el navegador.
- No uses información real de alumnos hasta desplegar y probar la web, la función y el acceso administrativo en el entorno previsto por la escuela.

Antes de publicar:

- Deshabilitá el registro público de usuarios en Supabase Auth; creá cuentas administrativas manualmente.
- Activá MFA y una política de contraseñas fuertes para las cuentas con rol `admin`.
- Configurá `ALLOWED_ORIGINS` con el dominio HTTPS definitivo de la web; dejá el origen local solo mientras lo uses para pruebas.
- Configurá también en el hosting cabeceras de seguridad como HSTS y protección contra framing; la política CSP del HTML no sustituye esas cabeceras HTTP.
