-- =====================================================================
-- B3 · Expediente con BeeHuman Storage (plan de cierre 2-feb-2027; diseño aprobado por Erik el 2-dic-2026)
--   1. Tablas: almacenes, almacenamiento_limites, doc_tipos, doc_tipos_empresa, documentos,
--      documento_versiones, documento_ubicaciones, documento_eventos, config_eventos.
--   2. Todas con tenant_id, RLS, bloqueo de cambio de tenant y llaves compuestas (id, tenant_id).
--   3. La app SOLO LEE (RLS: Administrador y Nómina del mismo cliente). Ninguna tabla tiene permisos de
--      escritura para anon, authenticated ni service_role: todo pasa por funciones.
--   4. Sin borrado físico: DELETE y TRUNCATE rechazados por disparador para TODO rol que ejecute esas
--      sentencias (app, service_role y también el dueño de las tablas mientras el disparador esté activo).
--      Alcance real: la app y la Edge Function no pueden desactivarlo (no son dueñas ni tienen privilegios
--      de escritura); un rol dueño/superusuario (postgres) SÍ puede desactivar o quitar el disparador con DDL.
--      Contra ese caso la defensa es operativa: solo Erik tiene esa credencial, todo DDL va por migraciones
--      revisadas, y los respaldos de B5 permiten restaurar.
--   5. Archivos: bucket privado «expedientes» SIN políticas de usuario. Solo la Edge Function «archivos»
--      (llave de servicio) sube, confirma, descarga y verifica, a través de doc_archivo_operar, que valida
--      al actor y todas las reglas. La clave del objeto la genera la base; nunca el navegador.
--   6. Una versión solo pasa a vigente cuando el servidor confirma tamaño, SHA-256 y tipo real.
--   7. Medición: uso físico del bucket por cliente (todas las versiones, incluidas históricas, pendientes
--      y huérfanos), avisos al 80 % / 95 %, límites preparados por plan (sin cobro ni bloqueo).
--   8. Conciliación para B5: huérfanos (objeto sin registro) y faltantes (registro sin objeto).
--   9. Plantilla documental inicial sugerida para cada cliente existente (editable).
-- Decisiones: A1–A6, D-B3-1 y precisiones 1–4 del 2-dic-2026 (ver claude/B3-modelo-datos-diseno-2dic.md).
-- =====================================================================
begin;

do $guarda$
declare v_pol text;
begin
  if to_regclass('public.documentos') is not null or to_regclass('public.doc_tipos') is not null then
    raise exception 'DETENIDO: B3 ya parece aplicada (existen tablas del expediente). No se aplicó nada.';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'DETENIDO: no existe el esquema storage de Supabase. No se aplicó nada.';
  end if;
  if to_regprocedure('public.tiene_rol(text[])') is null or to_regprocedure('public.en_alcance_persona(uuid)') is null
     or to_regprocedure('public.current_tenant_id()') is null or to_regprocedure('public.hoy_mx()') is null then
    raise exception 'DETENIDO: faltan funciones base (tiene_rol, en_alcance_persona, current_tenant_id, hoy_mx).';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'usuarios_tenant' and column_name = 'activo') then
    raise exception 'DETENIDO: B3 requiere B1 (usuarios_tenant.activo).';
  end if;
  if to_regprocedure('public.personal_cambiar_organizacion(uuid,jsonb,date,text)') is null then
    raise exception 'DETENIDO: B3 se aplica después de B2 (falta personal_cambiar_organizacion). Orden: B1 → B2 → B3.';
  end if;
  -- El bucket puede existir solo si quedó de una reversión de B3: privado y sin políticas que lo mencionen.
  if exists (select 1 from storage.buckets where id = 'expedientes' and public) then
    raise exception 'DETENIDO: el bucket «expedientes» ya existe y es público. Revísalo antes de aplicar B3.';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage'
             and (coalesce(qual, '') like '%expedientes%' or coalesce(with_check, '') like '%expedientes%')) then
    raise exception 'DETENIDO: hay políticas de storage que mencionan «expedientes». Revísalas antes de aplicar B3.';
  end if;
  -- Ninguna política de storage.objects puede abrir objetos sin filtrar por bucket (abriría «expedientes»).
  select string_agg(policyname, ', ') into v_pol from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and coalesce(qual, '') not like '%bucket_id%' and coalesce(with_check, '') not like '%bucket_id%';
  if v_pol is not null then
    raise exception 'DETENIDO: hay políticas en storage.objects que no filtran por bucket (%). Revísalas antes de aplicar B3.', v_pol;
  end if;
end $guarda$;

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table public.almacenes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id),
  empresa_id    uuid,
  proveedor     text not null default 'beehuman' check (proveedor in ('beehuman', 'onedrive', 'gdrive')),
  nombre        text not null default 'BeeHuman Storage' check (char_length(btrim(nombre)) between 1 and 80),
  estado        text not null default 'activo' check (estado in ('activo', 'desconectado')),
  configuracion jsonb not null default '{}'::jsonb,
  secreto_ref   text,
  creado_en     timestamptz not null default now(),
  unique (id, tenant_id),
  -- V1 (precisión 1): un único almacén predeterminado por cliente; nada por empresa.
  constraint almacenes_v1_sin_empresa check (empresa_id is null),
  constraint almacenes_v1_solo_beehuman check (proveedor = 'beehuman' and secreto_ref is null)
);
create unique index almacenes_predeterminado_uq on public.almacenes (tenant_id) where estado = 'activo';
comment on table public.almacenes is 'B3: dónde se guardan los archivos. V1: uno por cliente, «BeeHuman Storage». Preparado para OneDrive/Drive (posterior).';

create table public.almacenamiento_limites (
  tenant_id          uuid primary key references public.tenants(id),
  limite_bytes       bigint check (limite_bytes is null or limite_bytes > 0),
  aviso_porcentaje   int not null default 80 check (aviso_porcentaje between 1 and 99),
  bloquear_al_limite boolean not null default false,
  plan               text check (plan is null or char_length(plan) <= 40),
  actualizado_en     timestamptz not null default now(),
  constraint almacenamiento_limites_v1_sin_bloqueo check (not bloquear_al_limite)
);
comment on table public.almacenamiento_limites is 'B3: capacidad por cliente (sin cobro). El uso se calcula del bucket; aquí solo el límite y el aviso.';

create table public.doc_tipos (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id),
  clave             text not null check (clave ~ '^[a-z0-9_]{2,40}$'),
  nombre            text not null check (char_length(btrim(nombre)) between 2 and 80),
  categoria         text not null check (categoria in ('identificacion', 'domicilio', 'fiscal', 'seguridad_social',
                                                       'relacion_laboral', 'resguardo', 'otro')),
  ambito            text not null check (ambito in ('persona', 'relacion')),
  obligatorio       boolean not null default false,
  requiere_vigencia boolean not null default false,
  dias_aviso        int not null default 30 check (dias_aviso between 0 and 365),
  requiere_firma    boolean not null default false,
  de_baja           boolean not null default false,
  orden             int not null default 100,
  activo            boolean not null default true,
  sugerido          boolean not null default false,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz,
  unique (id, tenant_id),
  unique (tenant_id, clave),
  constraint doc_tipos_de_baja_laboral check (not de_baja or ambito = 'relacion')
);
create unique index doc_tipos_nombre_uq on public.doc_tipos (tenant_id, lower(btrim(nombre)));
comment on table public.doc_tipos is 'B3: tipos de documento del cliente. de_baja = se admite en relaciones laborales terminadas.';

create table public.doc_tipos_empresa (
  tenant_id  uuid not null references public.tenants(id),
  tipo_id    uuid not null,
  empresa_id uuid not null,
  regla      text not null check (regla in ('obligatorio', 'opcional', 'no_aplica')),
  actualizado_en timestamptz not null default now(),
  primary key (tipo_id, empresa_id),
  foreign key (tipo_id, tenant_id) references public.doc_tipos(id, tenant_id),
  foreign key (empresa_id, tenant_id) references public.empresas(id, tenant_id)
);
comment on table public.doc_tipos_empresa is 'B3: regla por empresa. Sin renglón = doc_tipos.obligatorio.';

create table public.documentos (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id),
  personal_id         uuid not null,
  empresa_id          uuid not null,
  relacion_laboral_id uuid,
  tipo_id             uuid not null,
  estado              text not null default 'activo' check (estado in ('activo', 'anulado')),
  fecha_emision       date,
  fecha_vencimiento   date,
  firma_estado        text not null default 'no_aplica' check (firma_estado in ('no_aplica', 'pendiente', 'firmado')),
  firma_fecha         date,
  notas               text check (notas is null or char_length(notas) <= 500),
  version_vigente_id  uuid,
  anulado_motivo      text,
  anulado_por         uuid,
  anulado_en          timestamptz,
  creado_por          uuid,
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz,
  unique (id, tenant_id),
  foreign key (personal_id, tenant_id) references public.personal(id, tenant_id),
  foreign key (empresa_id, tenant_id) references public.empresas(id, tenant_id),
  foreign key (relacion_laboral_id, tenant_id) references public.relaciones_laborales(id, tenant_id),
  foreign key (tipo_id, tenant_id) references public.doc_tipos(id, tenant_id),
  constraint documentos_anulacion check ((estado = 'anulado') = (anulado_motivo is not null and anulado_en is not null)),
  constraint documentos_anulado_motivo check (anulado_motivo is null or char_length(btrim(anulado_motivo)) between 3 and 500),
  constraint documentos_firma_fecha check (firma_estado = 'firmado' or firma_fecha is null),
  constraint documentos_fechas check (fecha_vencimiento is null or fecha_emision is null or fecha_vencimiento >= fecha_emision)
);
create index documentos_persona_idx on public.documentos (tenant_id, personal_id);
create index documentos_relacion_idx on public.documentos (relacion_laboral_id) where relacion_laboral_id is not null;
create index documentos_tipo_idx on public.documentos (tenant_id, tipo_id);
comment on column public.documentos.empresa_id is 'B3: empresa con la que se registró. No cambia aunque la persona cambie de empresa (precisión 2).';

create table public.documento_versiones (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null references public.tenants(id),
  documento_id         uuid not null,
  numero               int not null check (numero >= 1),
  naturaleza           text not null default 'cargado' check (naturaleza in ('cargado', 'generado', 'firmado')),
  deriva_de_version_id uuid,
  plantilla_version_id uuid,          -- B10 (sin FK hasta que exista la tabla)
  datos_usados         jsonb,         -- B10
  nombre_original      text not null check (char_length(nombre_original) between 1 and 200),
  mime_declarado       text not null,
  mime_detectado       text,
  tamano_declarado     bigint not null check (tamano_declarado between 1 and 10485760),
  tamano_bytes         bigint,
  sha256               text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  origen               text not null default 'archivo' check (origen in ('archivo', 'camara')),
  optimizada           boolean not null default false,
  estado_archivo       text not null default 'pendiente_confirmar'
                       check (estado_archivo in ('pendiente_confirmar', 'disponible', 'no_disponible', 'modificado', 'rechazado')),
  rechazo_motivo       text,
  subida_expira_en     timestamptz not null,
  verificado_en        timestamptz,
  creado_por           uuid,
  creado_en            timestamptz not null default now(),
  confirmado_en        timestamptz,
  unique (id, tenant_id),
  unique (documento_id, numero),
  foreign key (documento_id, tenant_id) references public.documentos(id, tenant_id),
  foreign key (deriva_de_version_id, tenant_id) references public.documento_versiones(id, tenant_id),
  constraint documento_versiones_optimizada check (not optimizada or (origen = 'camara' and mime_declarado = 'image/jpeg')),
  constraint documento_versiones_confirmada check (case
    when estado_archivo in ('disponible', 'no_disponible', 'modificado')
      then sha256 is not null and tamano_bytes is not null and confirmado_en is not null
    else sha256 is null and tamano_bytes is null and confirmado_en is null end),
  constraint documento_versiones_rechazo check ((estado_archivo = 'rechazado') = (rechazo_motivo is not null))
);
create index documento_versiones_doc_idx on public.documento_versiones (documento_id, numero desc);

alter table public.documentos
  add constraint documentos_version_vigente_fkey foreign key (version_vigente_id, tenant_id)
  references public.documento_versiones(id, tenant_id);

create table public.documento_ubicaciones (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id),
  version_id       uuid not null,
  almacen_id       uuid not null,
  proveedor        text not null check (proveedor in ('beehuman', 'onedrive', 'gdrive')),
  clave            text not null check (char_length(clave) between 10 and 300),
  principal        boolean not null default true,
  estado           text not null default 'pendiente_confirmar'
                   check (estado in ('pendiente_confirmar', 'disponible', 'no_disponible', 'modificado', 'rechazado', 'huerfano_conocido')),
  objeto_eliminado boolean not null default false,
  verificado_en    timestamptz,
  creado_en        timestamptz not null default now(),
  unique (id, tenant_id),
  unique (almacen_id, clave),
  foreign key (version_id, tenant_id) references public.documento_versiones(id, tenant_id),
  foreign key (almacen_id, tenant_id) references public.almacenes(id, tenant_id),
  -- La clave siempre empieza con el cliente dueño: un objeto nunca queda bajo la carpeta de otro.
  constraint documento_ubicaciones_clave_tenant check (split_part(clave, '/', 1) = tenant_id::text)
);
create unique index documento_ubicaciones_principal_uq on public.documento_ubicaciones (version_id) where principal;

create table public.documento_eventos (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null references public.tenants(id),
  documento_id uuid not null,
  version_id   uuid,
  personal_id  uuid not null,
  accion       text not null check (accion in ('crear', 'preparar_subida', 'confirmar', 'nueva_version', 'rechazar_subida',
                                               'abrir', 'descargar', 'datos', 'firma', 'anular', 'verificar', 'estado_archivo')),
  actor_id     uuid,
  actor_email  text,
  detalle      jsonb,
  en           timestamptz not null default now(),
  foreign key (documento_id, tenant_id) references public.documentos(id, tenant_id)
);
create index documento_eventos_doc_idx on public.documento_eventos (documento_id, en desc);
create index documento_eventos_persona_idx on public.documento_eventos (tenant_id, personal_id, en desc);

create table public.config_eventos (
  id         bigint generated always as identity primary key,
  tenant_id  uuid not null references public.tenants(id),
  entidad    text not null check (entidad in ('doc_tipo', 'doc_tipo_empresa', 'almacenamiento_limite', 'plantilla_documental')),
  entidad_id text,
  accion     text not null check (accion in ('crear', 'actualizar', 'quitar', 'cargar')),
  antes      jsonb,
  despues    jsonb,
  actor_id   uuid,
  en         timestamptz not null default now()
);
create index config_eventos_idx on public.config_eventos (tenant_id, en desc);

-- ---------------------------------------------------------------------
-- 2. Seguridad: solo lectura para la app; nada de escritura directa para nadie
-- ---------------------------------------------------------------------
do $seg$
declare t text;
begin
  foreach t in array array['almacenes', 'almacenamiento_limites', 'doc_tipos', 'doc_tipos_empresa', 'documentos',
                           'documento_versiones', 'documento_ubicaciones', 'documento_eventos', 'config_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
  end loop;
  foreach t in array array['almacenes', 'doc_tipos', 'doc_tipos_empresa', 'documentos', 'documento_versiones',
                           'documento_ubicaciones', 'documento_eventos', 'config_eventos', 'almacenamiento_limites'] loop
    if t <> 'almacenamiento_limites' then
      execute format('create trigger trg_bloquear_cambio_tenant before update on public.%I for each row execute function public.bloquear_cambio_tenant()', t);
    end if;
  end loop;
end $seg$;

grant select on public.doc_tipos, public.doc_tipos_empresa, public.documentos, public.documento_versiones,
                public.documento_eventos to authenticated;
grant select on public.almacenamiento_limites, public.config_eventos to authenticated;

-- Catálogo de tipos y reglas: Administrador y Nómina leen (Nómina solo lectura; escribir es del Administrador vía RPC).
create policy doc_tipos_select on public.doc_tipos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
create policy doc_tipos_empresa_select on public.doc_tipos_empresa for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina'));
-- Expediente: Administrador y Nómina del mismo cliente, dentro de su alcance.
create policy documentos_select on public.documentos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina')
         and public.en_alcance_persona(personal_id));
create policy documento_versiones_select on public.documento_versiones for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina')
         and exists (select 1 from public.documentos d where d.id = documento_id and d.tenant_id = documento_versiones.tenant_id
                     and public.en_alcance_persona(d.personal_id)));
create policy documento_eventos_select on public.documento_eventos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador', 'nomina')
         and public.en_alcance_persona(personal_id));
-- Configuración y capacidad: solo el Administrador.
create policy config_eventos_select on public.config_eventos for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
create policy almacenamiento_limites_select on public.almacenamiento_limites for select to authenticated
  using (tenant_id = public.current_tenant_id() and public.tiene_rol('administrador'));
-- almacenes y documento_ubicaciones: sin políticas → la app no las ve (las claves de objeto no salen al navegador).

-- ---------------------------------------------------------------------
-- 3. Disparadores de integridad
-- ---------------------------------------------------------------------
create function public.doc__proteger() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op in ('DELETE', 'TRUNCATE') then
    raise exception 'BeeHuman: % es parte del expediente y no se borra (se anula o se sustituye).', tg_table_name;
  end if;
  return new;
end $$;
do $prot$
declare t text;
begin
  foreach t in array array['almacenes', 'doc_tipos', 'documentos', 'documento_versiones', 'documento_ubicaciones',
                           'documento_eventos', 'config_eventos'] loop
    execute format('create trigger trg_doc_proteger before delete on public.%I for each row execute function public.doc__proteger()', t);
    execute format('create trigger trg_doc_proteger_truncate before truncate on public.%I for each statement execute function public.doc__proteger()', t);
  end loop;
end $prot$;

-- Historiales: solo inserción.
create function public.doc__solo_insercion() returns trigger
language plpgsql set search_path to '' as $$
begin
  raise exception 'BeeHuman: % es historial; no se modifica.', tg_table_name;
end $$;
create trigger trg_solo_insercion before update on public.documento_eventos for each row execute function public.doc__solo_insercion();
create trigger trg_solo_insercion before update on public.config_eventos for each row execute function public.doc__solo_insercion();

-- Documento: persona, empresa, relación y tipo coherentes; nunca cambian una vez creado.
create function public.doc__validar_documento() returns trigger
language plpgsql set search_path to '' as $$
declare v_ambito text; r record;
begin
  if tg_op = 'UPDATE' then
    if (new.personal_id, new.empresa_id, new.relacion_laboral_id, new.tipo_id, new.creado_por, new.creado_en)
       is distinct from (old.personal_id, old.empresa_id, old.relacion_laboral_id, old.tipo_id, old.creado_por, old.creado_en) then
      raise exception 'BeeHuman: la persona, empresa, relación laboral y tipo de un documento no cambian.';
    end if;
    if old.estado = 'anulado' then
      raise exception 'BeeHuman: un documento anulado no se modifica.';
    end if;
    return new;
  end if;
  select ambito into v_ambito from public.doc_tipos where id = new.tipo_id and tenant_id = new.tenant_id;
  if v_ambito = 'relacion' then
    if new.relacion_laboral_id is null then
      raise exception 'BeeHuman: este tipo de documento pertenece a una relación laboral; indica cuál.';
    end if;
    select personal_id, empresa_id into r from public.relaciones_laborales
     where id = new.relacion_laboral_id and tenant_id = new.tenant_id;
    if r.personal_id is distinct from new.personal_id or r.empresa_id is distinct from new.empresa_id then
      raise exception 'BeeHuman: la relación laboral no corresponde a esta persona y empresa.';
    end if;
  elsif new.relacion_laboral_id is not null then
    raise exception 'BeeHuman: este tipo de documento es personal; no se liga a una relación laboral.';
  end if;
  return new;
end $$;
create trigger trg_doc_validar before insert or update on public.documentos
  for each row execute function public.doc__validar_documento();

-- Versión: lo confirmado no cambia (tamaño, SHA-256, nombre, tipo); un rechazo es definitivo.
create function public.doc__validar_version() returns trigger
language plpgsql set search_path to '' as $$
begin
  if (new.documento_id, new.numero, new.naturaleza, new.nombre_original, new.mime_declarado, new.tamano_declarado,
      new.origen, new.optimizada, new.creado_por, new.creado_en, new.deriva_de_version_id, new.plantilla_version_id)
     is distinct from
     (old.documento_id, old.numero, old.naturaleza, old.nombre_original, old.mime_declarado, old.tamano_declarado,
      old.origen, old.optimizada, old.creado_por, old.creado_en, old.deriva_de_version_id, old.plantilla_version_id) then
    raise exception 'BeeHuman: los datos de una versión no cambian.';
  end if;
  if old.confirmado_en is not null and (new.sha256, new.tamano_bytes, new.mime_detectado, new.confirmado_en)
     is distinct from (old.sha256, old.tamano_bytes, old.mime_detectado, old.confirmado_en) then
    raise exception 'BeeHuman: la huella de una versión confirmada no cambia.';
  end if;
  if old.estado_archivo = 'rechazado' then
    raise exception 'BeeHuman: una versión rechazada no cambia.';
  end if;
  if old.estado_archivo <> 'pendiente_confirmar' and new.estado_archivo in ('pendiente_confirmar', 'rechazado') then
    raise exception 'BeeHuman: una versión confirmada no vuelve a pendiente ni se rechaza.';
  end if;
  return new;
end $$;
create trigger trg_doc_version_validar before update on public.documento_versiones
  for each row execute function public.doc__validar_version();

create function public.doc__validar_ubicacion() returns trigger
language plpgsql set search_path to '' as $$
begin
  if (new.version_id, new.almacen_id, new.proveedor, new.clave, new.creado_en)
     is distinct from (old.version_id, old.almacen_id, old.proveedor, old.clave, old.creado_en) then
    raise exception 'BeeHuman: la ubicación de un archivo no cambia de clave ni de almacén.';
  end if;
  return new;
end $$;
create trigger trg_doc_ubicacion_validar before update on public.documento_ubicaciones
  for each row execute function public.doc__validar_ubicacion();

-- ---------------------------------------------------------------------
-- 4. Funciones internas (no expuestas)
-- ---------------------------------------------------------------------
create function public.doc__mimes() returns text[]
language sql immutable set search_path to '' as $$ select array['application/pdf', 'image/jpeg', 'image/png'] $$;

create function public.doc__ext(p_mime text) returns text
language sql immutable set search_path to '' as $$
  select case p_mime when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' end
$$;

create function public.doc__evento(p_tenant uuid, p_documento uuid, p_version uuid, p_accion text,
                                   p_actor uuid, p_detalle jsonb default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  insert into public.documento_eventos (tenant_id, documento_id, version_id, personal_id, accion, actor_id, actor_email, detalle)
  select p_tenant, p_documento, p_version, d.personal_id, p_accion, p_actor,
         (select email::text from auth.users where id = p_actor), p_detalle
    from public.documentos d where d.id = p_documento and d.tenant_id = p_tenant;
end $$;

create function public.doc__config_evento(p_tenant uuid, p_entidad text, p_entidad_id text, p_accion text,
                                          p_antes jsonb, p_despues jsonb, p_actor uuid) returns void
language sql security definer set search_path to '' as $$
  insert into public.config_eventos (tenant_id, entidad, entidad_id, accion, antes, despues, actor_id)
  values (p_tenant, p_entidad, p_entidad_id, p_accion, p_antes, p_despues, p_actor);
$$;

-- Regla efectiva de un tipo para una empresa.
create function public.doc__regla(p_tipo uuid, p_empresa uuid) returns text
language sql stable security definer set search_path to '' as $$
  select coalesce((select te.regla from public.doc_tipos_empresa te where te.tipo_id = p_tipo and te.empresa_id = p_empresa),
                  (select case when t.obligatorio then 'obligatorio' else 'opcional' end from public.doc_tipos t where t.id = p_tipo));
$$;

-- Estado que ve el usuario (entregado solo con versión confirmada y archivo disponible).
create function public.doc__estado(p_documento uuid) returns text
language sql stable security definer set search_path to '' as $$
  select case
    when d.estado = 'anulado' then 'anulado'
    when v.id is null then
      case when exists (select 1 from public.documento_versiones x where x.documento_id = d.id
                         and x.estado_archivo = 'pendiente_confirmar' and x.subida_expira_en > now())
           then 'subida_incompleta' else 'falta' end
    when v.estado_archivo = 'no_disponible' then 'no_disponible'
    when v.estado_archivo = 'modificado' then 'modificado'
    when d.fecha_vencimiento is not null and d.fecha_vencimiento < public.hoy_mx() then 'vencido'
    when d.fecha_vencimiento is not null and d.fecha_vencimiento <= public.hoy_mx() + t.dias_aviso then 'por_vencer'
    else 'entregado' end
  from public.documentos d
  join public.doc_tipos t on t.id = d.tipo_id and t.tenant_id = d.tenant_id
  left join public.documento_versiones v on v.id = d.version_vigente_id and v.tenant_id = d.tenant_id
  where d.id = p_documento;
$$;

-- Actor de la Edge Function: usuario activo, Administrador o Nómina.
create function public.doc__actor(p_actor uuid) returns table(tenant_id uuid, rol text, email text)
language plpgsql stable security definer set search_path to '' as $$
begin
  return query select u.tenant_id, u.rol, au.email::text
    from public.usuarios_tenant u join auth.users au on au.id = u.user_id
   where u.user_id = p_actor and u.activo and u.rol in ('administrador', 'nomina');
  if not found then
    raise exception 'BeeHuman: sin permiso para el expediente.' using errcode = '42501';
  end if;
end $$;

-- Puede crearse un documento o versión de este tipo en esta relación (bajas: solo tipos de baja).
create function public.doc__validar_relacion(p_tipo uuid, p_relacion uuid) returns void
language plpgsql stable security definer set search_path to '' as $$
declare v_estado text; v_de_baja boolean;
begin
  if p_relacion is null then return; end if;
  select estado into v_estado from public.relaciones_laborales where id = p_relacion;
  select de_baja into v_de_baja from public.doc_tipos where id = p_tipo;
  if v_estado = 'anulada' then
    raise exception 'BeeHuman: la relación laboral está anulada; no admite documentos.';
  elsif v_estado = 'baja' and not v_de_baja then
    raise exception 'BeeHuman: la relación laboral terminó; solo admite documentos de baja (renuncia, finiquito…).';
  end if;
end $$;

create function public.doc__almacen(p_tenant uuid) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v uuid;
begin
  select id into v from public.almacenes where tenant_id = p_tenant and estado = 'activo';
  if v is null then
    insert into public.almacenes (tenant_id) values (p_tenant)
    on conflict (tenant_id) where estado = 'activo' do nothing;
    select id into v from public.almacenes where tenant_id = p_tenant and estado = 'activo';
  end if;
  return v;
end $$;

-- Plantilla documental inicial (D4). Idempotente por clave; no toca tipos ya existentes.
create function public.doc__plantilla_inicial(p_tenant uuid) returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  insert into public.doc_tipos (tenant_id, clave, nombre, categoria, ambito, obligatorio, requiere_vigencia, dias_aviso,
                                requiere_firma, de_baja, orden, sugerido)
  select p_tenant, x.clave, x.nombre, x.categoria, x.ambito, x.oblig, x.vig, x.dias, x.firma, x.baja, x.orden, true
  from (values
    ('ine',                 'INE o pasaporte',                  'identificacion',   'persona',  true,  true,  60, false, false, 10),
    ('curp',                'CURP',                             'identificacion',   'persona',  true,  false, 30, false, false, 11),
    ('acta_nacimiento',     'Acta de nacimiento',               'identificacion',   'persona',  false, false, 30, false, false, 12),
    ('comprobante_domicilio','Comprobante de domicilio',        'domicilio',        'persona',  true,  true,  90, false, false, 20),
    ('constancia_fiscal',   'Constancia de situación fiscal',   'fiscal',           'persona',  true,  false, 30, false, false, 30),
    ('nss',                 'Número de Seguridad Social (NSS)', 'seguridad_social', 'persona',  true,  false, 30, false, false, 40),
    ('alta_imss',           'Alta IMSS (acuse)',                'seguridad_social', 'relacion', false, false, 30, false, false, 41),
    ('contrato',            'Contrato firmado',                 'relacion_laboral', 'relacion', true,  false, 30, true,  false, 50),
    ('aviso_privacidad',    'Aviso de privacidad firmado',      'relacion_laboral', 'relacion', false, false, 30, true,  false, 51),
    ('solicitud_empleo',    'Solicitud de empleo',              'relacion_laboral', 'relacion', false, false, 30, false, false, 52),
    ('baja',                'Baja (renuncia o finiquito)',      'relacion_laboral', 'relacion', false, false, 30, true,  true,  59),
    ('resguardo_celular',   'Resguardo de celular',             'resguardo',        'relacion', false, false, 30, true,  false, 60),
    ('resguardo_computadora','Resguardo de computadora',        'resguardo',        'relacion', false, false, 30, true,  false, 61),
    ('resguardo_vehiculo',  'Resguardo de vehículo',            'resguardo',        'relacion', false, false, 30, true,  false, 62),
    ('resguardo_herramienta','Resguardo de herramienta',        'resguardo',        'relacion', false, false, 30, true,  false, 63)
  ) as x(clave, nombre, categoria, ambito, oblig, vig, dias, firma, baja, orden)
  where not exists (select 1 from public.doc_tipos t where t.tenant_id = p_tenant
                    and (t.clave = x.clave or lower(btrim(t.nombre)) = lower(x.nombre)));
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 5. RPC de la app (Administrador y Nómina; validan con la sesión)
-- ---------------------------------------------------------------------
create function public.doc_expediente(p_personal_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); v_empresa uuid;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: sin permiso para el expediente.' using errcode = '42501';
  end if;
  select empresa_id into v_empresa from public.personal where id = p_personal_id and tenant_id = v_tenant;
  if not found or not public.en_alcance_persona(p_personal_id) then
    raise exception 'BeeHuman: persona no encontrada.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'personal_id', p_personal_id,
    'empresa_actual_id', v_empresa,
    'relaciones', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'empresa_id', r.empresa_id, 'empresa', e.nombre,
                                    'estado', r.estado, 'fecha_ingreso', r.fecha_ingreso, 'fecha_baja', r.fecha_baja)
                                    order by r.fecha_ingreso desc nulls last)
                            from public.relaciones_laborales r join public.empresas e on e.id = r.empresa_id
                            where r.personal_id = p_personal_id and r.tenant_id = v_tenant and r.estado <> 'anulada'), '[]'),
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'clave', t.clave, 'nombre', t.nombre, 'categoria', t.categoria,
                                    'ambito', t.ambito, 'requiere_vigencia', t.requiere_vigencia, 'requiere_firma', t.requiere_firma,
                                    'de_baja', t.de_baja, 'dias_aviso', t.dias_aviso,
                                    'regla', public.doc__regla(t.id, v_empresa)) order by t.orden, t.nombre)
                       from public.doc_tipos t where t.tenant_id = v_tenant and t.activo), '[]'),
    'documentos', coalesce((select jsonb_agg(jsonb_build_object(
                                    'id', d.id, 'tipo_id', d.tipo_id, 'empresa_id', d.empresa_id, 'relacion_laboral_id', d.relacion_laboral_id,
                                    'estado', d.estado, 'estado_entrega', public.doc__estado(d.id),
                                    'fecha_emision', d.fecha_emision, 'fecha_vencimiento', d.fecha_vencimiento,
                                    'firma_estado', d.firma_estado, 'firma_fecha', d.firma_fecha, 'notas', d.notas,
                                    'anulado_motivo', d.anulado_motivo, 'anulado_en', d.anulado_en, 'creado_en', d.creado_en,
                                    'version_vigente_id', d.version_vigente_id,
                                    'versiones', (select jsonb_agg(jsonb_build_object('id', v.id, 'numero', v.numero, 'naturaleza', v.naturaleza,
                                                      'nombre', v.nombre_original, 'mime', coalesce(v.mime_detectado, v.mime_declarado),
                                                      'tamano', coalesce(v.tamano_bytes, v.tamano_declarado), 'estado_archivo', v.estado_archivo,
                                                      'rechazo_motivo', v.rechazo_motivo, 'origen', v.origen, 'optimizada', v.optimizada,
                                                      'creado_en', v.creado_en, 'confirmado_en', v.confirmado_en,
                                                      'creado_por', (select email from auth.users where id = v.creado_por))
                                                      order by v.numero desc)
                                                  from public.documento_versiones v where v.documento_id = d.id))
                                    order by d.creado_en)
                            from public.documentos d where d.personal_id = p_personal_id and d.tenant_id = v_tenant), '[]'));
end $$;

create function public.doc_crear(p_personal_id uuid, p_tipo_id uuid, p_relacion_id uuid default null,
                                 p_fecha_emision date default null, p_fecha_vencimiento date default null,
                                 p_notas text default null) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); t record; v_empresa uuid; v_id uuid;
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: sin permiso para el expediente.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.personal where id = p_personal_id and tenant_id = v_tenant)
     or not public.en_alcance_persona(p_personal_id) then
    raise exception 'BeeHuman: persona no encontrada.' using errcode = '42501';
  end if;
  select * into t from public.doc_tipos where id = p_tipo_id and tenant_id = v_tenant and activo;
  if not found then raise exception 'BeeHuman: tipo de documento no encontrado o inactivo.'; end if;
  if t.ambito = 'relacion' then
    select empresa_id into v_empresa from public.relaciones_laborales
     where id = p_relacion_id and tenant_id = v_tenant and personal_id = p_personal_id;
    if v_empresa is null then raise exception 'BeeHuman: indica una relación laboral de esta persona.'; end if;
    perform public.doc__validar_relacion(p_tipo_id, p_relacion_id);
  else
    if p_relacion_id is not null then raise exception 'BeeHuman: este tipo de documento es personal; no se liga a una relación laboral.'; end if;
    select empresa_id into v_empresa from public.personal where id = p_personal_id;
    if v_empresa is null then raise exception 'BeeHuman: la persona no tiene empresa asignada.'; end if;
  end if;
  if t.requiere_vigencia and p_fecha_vencimiento is null then
    raise exception 'BeeHuman: este documento requiere fecha de vencimiento.';
  end if;
  insert into public.documentos (tenant_id, personal_id, empresa_id, relacion_laboral_id, tipo_id, fecha_emision,
                                 fecha_vencimiento, firma_estado, notas, creado_por)
  values (v_tenant, p_personal_id, v_empresa, case when t.ambito = 'relacion' then p_relacion_id end, p_tipo_id,
          p_fecha_emision, p_fecha_vencimiento, case when t.requiere_firma then 'pendiente' else 'no_aplica' end,
          nullif(btrim(coalesce(p_notas, '')), ''), auth.uid())
  returning id into v_id;
  perform public.doc__evento(v_tenant, v_id, null, 'crear', auth.uid(),
                             jsonb_build_object('tipo', t.clave, 'empresa_id', v_empresa, 'relacion_laboral_id', p_relacion_id));
  return v_id;
end $$;

-- Fechas, firma y notas (con historial antes/después).
create function public.doc_actualizar(p_documento_id uuid, p_datos jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); d record; t record; v_antes jsonb; v_despues jsonb;
        v_campos text[] := array['fecha_emision', 'fecha_vencimiento', 'firma_estado', 'firma_fecha', 'notas'];
begin
  if not public.tiene_rol('administrador', 'nomina') then
    raise exception 'BeeHuman: sin permiso para el expediente.' using errcode = '42501';
  end if;
  select * into d from public.documentos where id = p_documento_id and tenant_id = v_tenant for update;
  if not found or not public.en_alcance_persona(d.personal_id) then
    raise exception 'BeeHuman: documento no encontrado.' using errcode = '42501';
  end if;
  if d.estado = 'anulado' then raise exception 'BeeHuman: un documento anulado no se modifica.'; end if;
  if exists (select 1 from jsonb_object_keys(p_datos) k where k <> all (v_campos)) then
    raise exception 'BeeHuman: solo se pueden cambiar fechas, firma y notas.';
  end if;
  select * into t from public.doc_tipos where id = d.tipo_id;
  perform public.doc__validar_relacion(d.tipo_id, d.relacion_laboral_id);
  v_antes := jsonb_build_object('fecha_emision', d.fecha_emision, 'fecha_vencimiento', d.fecha_vencimiento,
                                'firma_estado', d.firma_estado, 'firma_fecha', d.firma_fecha, 'notas', d.notas);
  update public.documentos set
    fecha_emision     = case when p_datos ? 'fecha_emision' then (p_datos->>'fecha_emision')::date else fecha_emision end,
    fecha_vencimiento = case when p_datos ? 'fecha_vencimiento' then (p_datos->>'fecha_vencimiento')::date else fecha_vencimiento end,
    firma_estado      = case when p_datos ? 'firma_estado' then p_datos->>'firma_estado' else firma_estado end,
    firma_fecha       = case when p_datos ? 'firma_fecha' then (p_datos->>'firma_fecha')::date
                             when p_datos ? 'firma_estado' and p_datos->>'firma_estado' <> 'firmado' then null else firma_fecha end,
    notas             = case when p_datos ? 'notas' then nullif(btrim(coalesce(p_datos->>'notas', '')), '') else notas end,
    actualizado_en    = now()
  where id = p_documento_id
  returning jsonb_build_object('fecha_emision', fecha_emision, 'fecha_vencimiento', fecha_vencimiento,
                               'firma_estado', firma_estado, 'firma_fecha', firma_fecha, 'notas', notas) into v_despues;
  if t.requiere_vigencia and (v_despues->>'fecha_vencimiento') is null then
    raise exception 'BeeHuman: este documento requiere fecha de vencimiento.';
  end if;
  if not t.requiere_firma and v_despues->>'firma_estado' <> 'no_aplica' then
    raise exception 'BeeHuman: este tipo de documento no lleva firma.';
  end if;
  if v_despues is distinct from v_antes then
    perform public.doc__evento(v_tenant, p_documento_id, null,
      case when (v_antes->>'firma_estado') is distinct from (v_despues->>'firma_estado') then 'firma' else 'datos' end,
      auth.uid(), jsonb_build_object('antes', v_antes, 'despues', v_despues));
  end if;
end $$;

-- Anulación lógica: solo Administrador, motivo obligatorio; no toca versiones, archivos ni historial.
create function public.doc_anular(p_documento_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); d record; v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador puede anular documentos.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 3 then raise exception 'BeeHuman: escribe el motivo de la anulación.'; end if;
  select * into d from public.documentos where id = p_documento_id and tenant_id = v_tenant for update;
  if not found then raise exception 'BeeHuman: documento no encontrado.' using errcode = '42501'; end if;
  if d.estado = 'anulado' then raise exception 'BeeHuman: el documento ya está anulado.'; end if;
  update public.documentos set estado = 'anulado', anulado_motivo = left(v_motivo, 500), anulado_por = auth.uid(),
         anulado_en = now(), actualizado_en = now()
   where id = p_documento_id;
  perform public.doc__evento(v_tenant, p_documento_id, null, 'anular', auth.uid(), jsonb_build_object('motivo', left(v_motivo, 500)));
end $$;

-- Configuración (solo Administrador; historial en config_eventos).
create function public.doc_tipo_guardar(p_id uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); v_antes jsonb; v_id uuid := p_id; v_despues jsonb;
        v_campos text[] := array['clave', 'nombre', 'categoria', 'ambito', 'obligatorio', 'requiere_vigencia', 'dias_aviso',
                                 'requiere_firma', 'de_baja', 'orden', 'activo'];
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador configura los tipos de documento.' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_object_keys(p_datos) k where k <> all (v_campos)) then
    raise exception 'BeeHuman: campo no permitido en el tipo de documento.';
  end if;
  if p_id is null then
    insert into public.doc_tipos (tenant_id, clave, nombre, categoria, ambito, obligatorio, requiere_vigencia, dias_aviso,
                                  requiere_firma, de_baja, orden, activo)
    values (v_tenant, p_datos->>'clave', btrim(p_datos->>'nombre'), p_datos->>'categoria', p_datos->>'ambito',
            coalesce((p_datos->>'obligatorio')::boolean, false), coalesce((p_datos->>'requiere_vigencia')::boolean, false),
            coalesce((p_datos->>'dias_aviso')::int, 30), coalesce((p_datos->>'requiere_firma')::boolean, false),
            coalesce((p_datos->>'de_baja')::boolean, false), coalesce((p_datos->>'orden')::int, 100),
            coalesce((p_datos->>'activo')::boolean, true))
    returning id, to_jsonb(doc_tipos.*) into v_id, v_despues;
    perform public.doc__config_evento(v_tenant, 'doc_tipo', v_id::text, 'crear', null, v_despues, auth.uid());
  else
    select to_jsonb(t.*) into v_antes from public.doc_tipos t where id = p_id and tenant_id = v_tenant for update;
    if v_antes is null then raise exception 'BeeHuman: tipo de documento no encontrado.' using errcode = '42501'; end if;
    if (p_datos ? 'ambito' and p_datos->>'ambito' <> v_antes->>'ambito'
        or p_datos ? 'clave' and p_datos->>'clave' <> v_antes->>'clave')
       and exists (select 1 from public.documentos where tipo_id = p_id) then
      raise exception 'BeeHuman: la clave y el ámbito no cambian cuando el tipo ya tiene documentos.';
    end if;
    update public.doc_tipos set
      clave = coalesce(p_datos->>'clave', clave), nombre = coalesce(btrim(p_datos->>'nombre'), nombre),
      categoria = coalesce(p_datos->>'categoria', categoria), ambito = coalesce(p_datos->>'ambito', ambito),
      obligatorio = coalesce((p_datos->>'obligatorio')::boolean, obligatorio),
      requiere_vigencia = coalesce((p_datos->>'requiere_vigencia')::boolean, requiere_vigencia),
      dias_aviso = coalesce((p_datos->>'dias_aviso')::int, dias_aviso),
      requiere_firma = coalesce((p_datos->>'requiere_firma')::boolean, requiere_firma),
      de_baja = coalesce((p_datos->>'de_baja')::boolean, de_baja), orden = coalesce((p_datos->>'orden')::int, orden),
      activo = coalesce((p_datos->>'activo')::boolean, activo), actualizado_en = now()
    where id = p_id returning to_jsonb(doc_tipos.*) into v_despues;
    if (v_despues - 'actualizado_en') is distinct from (v_antes - 'actualizado_en') then
      perform public.doc__config_evento(v_tenant, 'doc_tipo', p_id::text, 'actualizar', v_antes, v_despues, auth.uid());
    end if;
  end if;
  return v_id;
end $$;

-- p_regla null = quitar la regla de la empresa (vuelve a la del cliente).
create function public.doc_tipo_empresa_guardar(p_tipo_id uuid, p_empresa_id uuid, p_regla text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); v_antes text;
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador configura los tipos de documento.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.doc_tipos where id = p_tipo_id and tenant_id = v_tenant)
     or not exists (select 1 from public.empresas where id = p_empresa_id and tenant_id = v_tenant) then
    raise exception 'BeeHuman: tipo o empresa no encontrados.' using errcode = '42501';
  end if;
  select regla into v_antes from public.doc_tipos_empresa where tipo_id = p_tipo_id and empresa_id = p_empresa_id;
  if p_regla is null then
    delete from public.doc_tipos_empresa where tipo_id = p_tipo_id and empresa_id = p_empresa_id;
  else
    insert into public.doc_tipos_empresa (tenant_id, tipo_id, empresa_id, regla) values (v_tenant, p_tipo_id, p_empresa_id, p_regla)
    on conflict (tipo_id, empresa_id) do update set regla = excluded.regla, actualizado_en = now();
  end if;
  if v_antes is distinct from p_regla then
    perform public.doc__config_evento(v_tenant, 'doc_tipo_empresa', p_tipo_id::text || '/' || p_empresa_id::text,
      case when v_antes is null then 'crear' when p_regla is null then 'quitar' else 'actualizar' end,
      to_jsonb(v_antes), to_jsonb(p_regla), auth.uid());
  end if;
end $$;

create function public.doc_plantilla_cargar() returns int
language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); n int;
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador configura los tipos de documento.' using errcode = '42501';
  end if;
  n := public.doc__plantilla_inicial(v_tenant);
  if n > 0 then perform public.doc__config_evento(v_tenant, 'plantilla_documental', null, 'cargar', null, to_jsonb(n), auth.uid()); end if;
  return n;
end $$;

-- Uso físico del bucket por cliente: TODO objeto bajo su carpeta (versiones históricas, pendientes, huérfanos).
create function public.doc__uso_bytes(p_tenant uuid) returns bigint
language sql stable security definer set search_path to '' as $$
  select coalesce(sum(coalesce((o.metadata->>'size')::bigint, 0)), 0)::bigint
    from storage.objects o where o.bucket_id = 'expedientes' and split_part(o.name, '/', 1) = p_tenant::text;
$$;

create function public.doc_uso_almacenamiento() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_tenant uuid := public.current_tenant_id(); v_uso bigint; l record; v_pct numeric;
begin
  if not public.tiene_rol('administrador') then
    raise exception 'BeeHuman: solo el Administrador ve el uso de almacenamiento.' using errcode = '42501';
  end if;
  v_uso := public.doc__uso_bytes(v_tenant);
  select * into l from public.almacenamiento_limites where tenant_id = v_tenant;
  v_pct := case when l.limite_bytes is null then null else round(100.0 * v_uso / l.limite_bytes, 1) end;
  return jsonb_build_object(
    'uso_bytes', v_uso,
    'versiones_confirmadas_bytes', (select coalesce(sum(v.tamano_bytes), 0) from public.documento_versiones v
                                    where v.tenant_id = v_tenant and v.estado_archivo in ('disponible', 'modificado')),
    'archivos', (select count(*) from storage.objects o where o.bucket_id = 'expedientes' and split_part(o.name, '/', 1) = v_tenant::text),
    'limite_bytes', l.limite_bytes, 'plan', l.plan, 'porcentaje', v_pct,
    'aviso', case when v_pct is null then 'sin_limite' when v_pct >= 95 then 'critico'
                  when v_pct >= coalesce(l.aviso_porcentaje, 80) then 'aviso' else 'normal' end);
end $$;

-- ---------------------------------------------------------------------
-- 6. Operaciones de archivo: SOLO la Edge Function «archivos» (service_role). Valida al actor.
--    preparar → (subida directa al bucket con destino de un solo uso, sin sobrescribir) → confirmar
--    confirmar inválido → rechazado (la función elimina ese objeto exacto y reporta con rechazo_resultado)
--    descargar / abrir → registra y devuelve la clave para un enlace de 60 s
--    verificar_resultado → disponible / no_disponible / modificado
-- ---------------------------------------------------------------------
create function public.doc_archivo_operar(p_actor uuid, p_accion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a record; d record; v record; u record; t record;
        v_ver uuid; v_num int; v_clave text; v_alm uuid; v_mime text; v_tam bigint; v_sha text; v_motivo text;
        v_max bigint := 10485760; v_nuevo text;
begin
  select * into a from public.doc__actor(p_actor);

  if p_accion = 'preparar' then
    select * into d from public.documentos where id = (p_datos->>'documento_id')::uuid and tenant_id = a.tenant_id for update;
    if not found then raise exception 'BeeHuman: documento no encontrado.' using errcode = '42501'; end if;
    if d.estado = 'anulado' then raise exception 'BeeHuman: un documento anulado no admite versiones.'; end if;
    perform public.doc__validar_relacion(d.tipo_id, d.relacion_laboral_id);
    v_mime := p_datos->>'mime'; v_tam := (p_datos->>'tamano')::bigint;
    if v_mime is null or v_mime <> all (public.doc__mimes()) then
      raise exception 'BeeHuman: formato no permitido. Solo PDF, JPG o PNG.';
    end if;
    if v_tam is null or v_tam < 1 or v_tam > v_max then
      raise exception 'BeeHuman: el archivo debe pesar como máximo 10 MB.';
    end if;
    select coalesce(max(numero), 0) + 1 into v_num from public.documento_versiones where documento_id = d.id;
    v_ver := gen_random_uuid();
    v_alm := public.doc__almacen(a.tenant_id);
    -- Clave exacta: tenant / persona / documento / versión; sin nombres ni datos personales.
    v_clave := a.tenant_id || '/' || d.personal_id || '/' || d.id || '/v' || v_num || '-' || v_ver || '.' || public.doc__ext(v_mime);
    insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado,
                                            origen, optimizada, subida_expira_en, creado_por)
    values (v_ver, a.tenant_id, d.id, v_num, left(coalesce(nullif(btrim(p_datos->>'nombre'), ''), 'archivo'), 200), v_mime, v_tam,
            coalesce(p_datos->>'origen', 'archivo'), coalesce((p_datos->>'optimizada')::boolean, false),
            now() + interval '2 hours', p_actor);
    insert into public.documento_ubicaciones (tenant_id, version_id, almacen_id, proveedor, clave)
    values (a.tenant_id, v_ver, v_alm, 'beehuman', v_clave);
    perform public.doc__evento(a.tenant_id, d.id, v_ver, 'preparar_subida', p_actor,
                               jsonb_build_object('numero', v_num, 'mime', v_mime, 'tamano', v_tam, 'origen', coalesce(p_datos->>'origen', 'archivo')));
    return jsonb_build_object('version_id', v_ver, 'numero', v_num, 'bucket', 'expedientes', 'clave', v_clave,
                              'expira_en', now() + interval '2 hours');

  elsif p_accion in ('confirmar', 'rechazo_resultado', 'descargar', 'abrir', 'verificar_resultado') then
    select * into v from public.documento_versiones where id = (p_datos->>'version_id')::uuid and tenant_id = a.tenant_id for update;
    if not found then raise exception 'BeeHuman: versión no encontrada.' using errcode = '42501'; end if;
    select * into d from public.documentos where id = v.documento_id for update;
    select * into u from public.documento_ubicaciones where version_id = v.id and principal;

    if p_accion = 'confirmar' then
      if v.estado_archivo <> 'pendiente_confirmar' then
        raise exception 'BeeHuman: esta versión ya fue confirmada o rechazada.';
      end if;
      v_tam := (p_datos->>'tamano')::bigint; v_sha := lower(p_datos->>'sha256'); v_mime := p_datos->>'mime_detectado';
      v_motivo := case
        when coalesce((p_datos->>'existe')::boolean, true) = false then 'el archivo no llegó al almacenamiento'
        when v.subida_expira_en <= now() then 'plazo de subida vencido'
        when d.estado = 'anulado' then 'el documento fue anulado'
        when v_tam is null or v_tam < 1 or v_tam > v_max then 'el archivo supera 10 MB o está vacío'
        when v_mime is null or v_mime <> all (public.doc__mimes()) then 'el contenido real no es PDF, JPG ni PNG'
        when v_sha is null or v_sha !~ '^[0-9a-f]{64}$' then 'huella SHA-256 inválida'
      end;
      if v_motivo is not null then
        update public.documento_versiones set estado_archivo = 'rechazado', rechazo_motivo = v_motivo where id = v.id;
        update public.documento_ubicaciones set estado = 'rechazado' where id = u.id;
        perform public.doc__evento(a.tenant_id, d.id, v.id, 'rechazar_subida', p_actor,
                                   jsonb_build_object('motivo', v_motivo, 'tamano', v_tam, 'mime_detectado', v_mime));
        return jsonb_build_object('ok', false, 'motivo', v_motivo, 'eliminar_clave', u.clave);
      end if;
      update public.documento_versiones set estado_archivo = 'disponible', tamano_bytes = v_tam, sha256 = v_sha,
             mime_detectado = v_mime, confirmado_en = now(), verificado_en = now()
       where id = v.id;
      update public.documento_ubicaciones set estado = 'disponible', verificado_en = now() where id = u.id;
      -- Precisión 3: la nueva versión sustituye a la vigente SOLO aquí, después de la confirmación del servidor.
      update public.documentos set version_vigente_id = v.id, actualizado_en = now() where id = d.id;
      perform public.doc__evento(a.tenant_id, d.id, v.id, case when d.version_vigente_id is null then 'confirmar' else 'nueva_version' end,
                                 p_actor, jsonb_build_object('numero', v.numero, 'tamano', v_tam, 'sha256', v_sha,
                                                             'sustituye', d.version_vigente_id));
      return jsonb_build_object('ok', true, 'version_id', v.id, 'estado_entrega', public.doc__estado(d.id));

    elsif p_accion = 'rechazo_resultado' then
      if v.estado_archivo <> 'rechazado' then raise exception 'BeeHuman: la versión no está rechazada.'; end if;
      update public.documento_ubicaciones
         set objeto_eliminado = coalesce((p_datos->>'eliminado')::boolean, false),
             estado = case when coalesce((p_datos->>'eliminado')::boolean, false) then 'rechazado' else 'huerfano_conocido' end
       where id = u.id;
      return jsonb_build_object('ok', true);

    elsif p_accion in ('descargar', 'abrir') then
      if v.estado_archivo <> 'disponible' then
        raise exception 'BeeHuman: el archivo de esta versión no está disponible (%).', v.estado_archivo;
      end if;
      perform public.doc__evento(a.tenant_id, d.id, v.id, p_accion, p_actor, jsonb_build_object('numero', v.numero));
      return jsonb_build_object('bucket', 'expedientes', 'clave', u.clave, 'segundos', 60,
                                'nombre', v.nombre_original, 'mime', coalesce(v.mime_detectado, v.mime_declarado), 'sha256', v.sha256);

    else -- verificar_resultado
      if v.estado_archivo in ('pendiente_confirmar', 'rechazado') then
        raise exception 'BeeHuman: solo se verifican versiones confirmadas.';
      end if;
      v_nuevo := case when coalesce((p_datos->>'existe')::boolean, false) = false then 'no_disponible'
                      when lower(p_datos->>'sha256') = v.sha256 then 'disponible' else 'modificado' end;
      update public.documento_versiones set estado_archivo = v_nuevo, verificado_en = now() where id = v.id;
      update public.documento_ubicaciones set estado = v_nuevo, verificado_en = now() where id = u.id;
      perform public.doc__evento(a.tenant_id, d.id, v.id, case when v_nuevo = v.estado_archivo then 'verificar' else 'estado_archivo' end,
                                 p_actor, jsonb_build_object('antes', v.estado_archivo, 'despues', v_nuevo));
      return jsonb_build_object('estado_archivo', v_nuevo, 'clave', u.clave);
    end if;
  else
    raise exception 'BeeHuman: acción de archivo desconocida.';
  end if;
end $$;

-- Para «verificar» la función necesita la clave y la huella esperada antes de leer el objeto.
create function public.doc_archivo_destino(p_actor uuid, p_version_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare a record; r record;
begin
  select * into a from public.doc__actor(p_actor);
  select u.clave, v.sha256, v.estado_archivo, v.documento_id into r
    from public.documento_versiones v join public.documento_ubicaciones u on u.version_id = v.id and u.principal
   where v.id = p_version_id and v.tenant_id = a.tenant_id;
  if not found then raise exception 'BeeHuman: versión no encontrada.' using errcode = '42501'; end if;
  return jsonb_build_object('bucket', 'expedientes', 'clave', r.clave, 'sha256', r.sha256, 'estado_archivo', r.estado_archivo);
end $$;

-- Conciliación (B5): huérfanos = objeto sin ubicación válida; faltantes = ubicación confirmada sin objeto.
create function public.doc_conciliacion(p_tenant uuid default null)
returns table(tenant_id uuid, tipo text, clave text, version_id uuid, detalle text)
language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := p_tenant;
begin
  if auth.uid() is not null then          -- desde la app: solo el Administrador, solo su cliente
    if not public.tiene_rol('administrador') then
      raise exception 'BeeHuman: solo el Administrador ve la conciliación.' using errcode = '42501';
    end if;
    v_t := public.current_tenant_id();
  end if;
  return query
  select split_part(o.name, '/', 1)::uuid, 'huerfano'::text, o.name::text, x.version_id,
         case when x.estado = 'huerfano_conocido' then 'rechazado; no se pudo eliminar'
              when x.estado = 'rechazado' then 'rechazado; marcado como eliminado pero el objeto existe'
              else 'objeto sin registro en BeeHuman' end
    from storage.objects o
    left join public.documento_ubicaciones x on x.clave = o.name
   where o.bucket_id = 'expedientes'
     and (v_t is null or split_part(o.name, '/', 1) = v_t::text)
     and (x.id is null or x.estado in ('rechazado', 'huerfano_conocido'))
  union all
  select x.tenant_id, 'faltante', x.clave, x.version_id, 'registro ' || x.estado || ' sin objeto en el bucket'
    from public.documento_ubicaciones x
   where x.estado in ('disponible', 'modificado')
     and (v_t is null or x.tenant_id = v_t)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'expedientes' and o.name = x.clave)
  union all
  select x.tenant_id, 'pendiente_vencido', x.clave, x.version_id,
         'subida no confirmada y vencida; ' || case when exists (select 1 from storage.objects o where o.bucket_id = 'expedientes'
                                                                  and o.name = x.clave) then 'el objeto existe' else 'sin objeto' end
    from public.documento_ubicaciones x join public.documento_versiones v on v.id = x.version_id
   where x.estado = 'pendiente_confirmar' and v.subida_expira_en <= now()
     and (v_t is null or x.tenant_id = v_t);
end $$;

-- ---------------------------------------------------------------------
-- 7. Permisos de ejecución
-- ---------------------------------------------------------------------
do $perm$
declare f text;
begin
  -- Internas: nadie las ejecuta directo.
  foreach f in array array['public.doc__proteger()', 'public.doc__solo_insercion()', 'public.doc__validar_documento()',
      'public.doc__validar_version()', 'public.doc__validar_ubicacion()', 'public.doc__mimes()', 'public.doc__ext(text)',
      'public.doc__evento(uuid,uuid,uuid,text,uuid,jsonb)', 'public.doc__config_evento(uuid,text,text,text,jsonb,jsonb,uuid)',
      'public.doc__regla(uuid,uuid)', 'public.doc__estado(uuid)', 'public.doc__actor(uuid)', 'public.doc__validar_relacion(uuid,uuid)',
      'public.doc__almacen(uuid)', 'public.doc__plantilla_inicial(uuid)', 'public.doc__uso_bytes(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f);
  end loop;
  -- App (Administrador y Nómina; cada función valida el rol).
  foreach f in array array['public.doc_expediente(uuid)', 'public.doc_crear(uuid,uuid,uuid,date,date,text)',
      'public.doc_actualizar(uuid,jsonb)', 'public.doc_anular(uuid,text)', 'public.doc_tipo_guardar(uuid,jsonb)',
      'public.doc_tipo_empresa_guardar(uuid,uuid,text)', 'public.doc_plantilla_cargar()', 'public.doc_uso_almacenamiento()',
      'public.doc_conciliacion(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Solo la Edge Function.
  foreach f in array array['public.doc_archivo_operar(uuid,text,jsonb)', 'public.doc_archivo_destino(uuid,uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  execute 'grant execute on function public.doc_conciliacion(uuid) to service_role';
end $perm$;

-- ---------------------------------------------------------------------
-- 8. Bucket privado (sin políticas; límites también en el propio bucket)
-- ---------------------------------------------------------------------
-- Si el bucket quedó de una reversión anterior (privado, sin políticas; validado en la guardia), se reutiliza
-- con los mismos límites; sus archivos previos aparecerán como huérfanos en doc_conciliacion.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expedientes', 'expedientes', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 9. Plantilla sugerida para los clientes existentes
-- ---------------------------------------------------------------------
do $plantilla$ begin perform public.doc__plantilla_inicial(id) from public.tenants; end $plantilla$;

commit;
