const MONTHS = [
  { number: 3, name: "marzo" },
  { number: 4, name: "abril" },
  { number: 5, name: "mayo" },
  { number: 6, name: "junio" },
  { number: 7, name: "julio" },
  { number: 8, name: "agosto" },
  { number: 9, name: "septiembre" },
  { number: 10, name: "octubre" },
  { number: 11, name: "noviembre" },
  { number: 12, name: "diciembre" }
];
const SCHOOL_YEARS = Array.from({ length: 6 }, (_, index) => `${index + 1}° año`);
const ADMIN_ROUTE = "#/equipo-rbg";

const config = window.PROA_SUPABASE_CONFIG;
const db = config && window.supabase
  ? window.supabase.createClient(config.url, config.publishableKey)
  : null;
const app = document.querySelector("#app");
const familyLink = document.querySelector("#family-link");
const studentDialog = document.querySelector("#student-dialog");
const paymentsDialog = document.querySelector("#payments-dialog");
const codeDialog = document.querySelector("#code-dialog");
const toast = document.querySelector("#toast");
const cycle = Number(config?.cycle) || new Date().getFullYear();
let adminUser = null;
let adminData = { students: [], payments: [], fee: null };
let activeStudentId = null;
let toastTimer;
let routeGeneration = 0;

function isCurrentAdminRoute(generation = routeGeneration) {
  return generation === routeGeneration && location.hash === ADMIN_ROUTE;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function formatCurrency(value) {
  if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "Sin configurar";
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0
  }).format(Number(value));
}

function normalizedDni(value) {
  return value.replace(/\D/g, "");
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function exportAdminCsv() {
  const payments = new Map(adminData.payments.map((payment) => [
    `${payment.student_id}:${payment.month}`,
    payment
  ]));
  const headers = [
    "Alumno",
    "DNI",
    "Año",
    "Ciclo",
    "Estado del alumno",
    ...MONTHS.flatMap((month) => [
      `${month.name} - estado`,
      `${month.name} - importe`,
      `${month.name} - fecha`
    ])
  ];
  const rows = adminData.students.map((student) => [
    student.full_name,
    student.dni,
    student.course,
    student.cycle,
    student.is_active ? "Activo" : "Dado de baja",
    ...MONTHS.flatMap((month) => {
      const payment = payments.get(`${student.id}:${month.number}`);
      return [
        payment ? "Pagado" : "Pendiente",
        payment?.amount_ars ?? "",
        payment ? new Intl.DateTimeFormat("es-AR").format(new Date(payment.paid_at)) : ""
      ];
    })
  ]);
  const csv = `\uFEFF${[headers, ...rows]
    .map((row) => row.map(csvCell).join(";"))
    .join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `cooperadora-proa-cuotas-${cycle}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function setNavigation(isAdmin) {
  if (isAdmin) familyLink.removeAttribute("aria-current");
  else familyLink.setAttribute("aria-current", "page");
}

function replaceAdminUrl(params) {
  const query = params.toString();
  history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}${ADMIN_ROUTE}`);
}

function renderSetupError(message) {
  if (location.hash !== ADMIN_ROUTE) return;
  app.innerHTML = `<section class="page-shell admin-main"><p class="prototype-warning">${escapeHtml(message)}</p></section>`;
}

function renderFamily() {
  setNavigation(false);
  app.innerHTML = `
    <section class="hero family-hero">
      <div class="page-shell hero-inner">
        <p class="eyebrow">COMUNIDAD EDUCATIVA · PROA REBECA GUBER</p>
        <h1>Ideas que<br>se vuelven<br><em>futuro.</em></h1>
        <p class="hero-copy">La cooperadora impulsa lo que pasa cuando una comunidad aprende, crea y construye en equipo.</p>
        <div class="hero-signature"><span class="signature-line"></span><span>COOPERADORA EN MOVIMIENTO</span><span class="signature-year">CICLO ${cycle}</span></div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <span class="hero-art-label">APRENDER / HACER / COMPARTIR</span>
        <svg viewBox="0 0 500 500" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="250" cy="250" r="205" stroke="currentColor" stroke-opacity=".24"/>
          <circle cx="250" cy="250" r="160" stroke="currentColor" stroke-opacity=".16"/>
          <path d="M45 250H455M250 45V455M105 105L395 395M395 105L105 395" stroke="currentColor" stroke-opacity=".18"/>
          <path d="M250 88L412 250L250 412L88 250L250 88Z" stroke="currentColor" stroke-width="1.5"/>
          <path d="M250 150L350 250L250 350L150 250L250 150Z" fill="#C9F35A"/>
          <path d="M202 202H298V298H202V202Z" fill="#17172D"/>
          <path d="M219 219H281V281H219V219Z" fill="#FF765C"/>
          <circle cx="250" cy="250" r="7" fill="#F4F0E7"/>
          <circle cx="250" cy="45" r="5" fill="#FF765C"/>
          <circle cx="455" cy="250" r="5" fill="#C9F35A"/>
        </svg>
        <span class="hero-art-caption">PROA<br>REBECA GUBER</span>
      </div>
    </section>
    <section class="lookup-section">
      <div class="page-shell lookup-inner">
        <div class="section-heading">
          <p class="eyebrow">CONSULTA DE CUOTAS</p>
          <h2>Buscá tu estado</h2>
          <p>Ingresá el DNI y el código privado que te entregó la cooperadora.</p>
        </div>
        <form id="lookup-form" class="lookup-form">
          <div class="field">
            <label for="lookup-dni">DNI del alumno</label>
            <input id="lookup-dni" name="dni" inputmode="numeric" autocomplete="off" required placeholder="Escribí el número sin puntos">
          </div>
          <div class="field">
            <label for="lookup-code">Código familiar</label>
            <input id="lookup-code" name="code" type="password" autocomplete="one-time-code" minlength="16" maxlength="80" required placeholder="Código privado">
          </div>
          <button class="button button-primary" type="submit">Consultar <span aria-hidden="true">→</span></button>
        </form>
      </div>
    </section>
    <section class="result-section" id="result-section" aria-live="polite" hidden>
      <div class="page-shell result-container" id="result"></div>
    </section>`;

  document.querySelector("#lookup-form").addEventListener("submit", lookupFamily);
}

async function lookupFamily(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const dni = normalizedDni(document.querySelector("#lookup-dni").value);
  const code = document.querySelector("#lookup-code").value.trim();
  const section = document.querySelector("#result-section");
  const result = document.querySelector("#result");
  section.hidden = false;

  if (!db) {
    result.innerHTML = `<p class="result-empty">La conexión no está configurada. Contactá al administrador.</p>`;
    return;
  }
  if (!/^\d{7,9}$/.test(dni) || !/^[A-Za-z0-9-]{16,80}$/.test(code)) {
    result.innerHTML = `<p class="result-empty">Revisá el DNI y el código privado.</p>`;
    return;
  }

  button.disabled = true;
  button.textContent = "Consultando…";
  result.innerHTML = `<p class="result-empty">Buscando el estado de las cuotas…</p>`;
  try {
    const { data, error } = await db.functions.invoke("family-lookup", {
      body: { dni, code }
    });
    if (error) {
      console.error("Falló la consulta familiar.", error);
      let message = "No se pudo completar la consulta. Intentá nuevamente más tarde.";
      if (error.context instanceof Response) {
        const details = await error.context.json().catch(() => null);
        if (details?.error) message = details.error;
      }
      result.innerHTML = `<p class="result-empty">${escapeHtml(message)}</p>`;
      return;
    }
    renderFamilyResult(data, result);
  } catch (error) {
    console.error("Falló la consulta familiar.", error);
    result.innerHTML = `<p class="result-empty">No se pudo conectar. Verificá tu conexión e intentá nuevamente.</p>`;
  } finally {
    button.disabled = false;
    button.innerHTML = `Consultar <span aria-hidden="true">→</span>`;
  }
}

function renderFamilyResult(data, result) {
  if (!data?.student || !Array.isArray(data.months)) {
    result.innerHTML = `<p class="result-empty">La respuesta recibida no tiene el formato esperado. Contactá a la cooperadora.</p>`;
    return;
  }
  result.innerHTML = `
    <div class="student-result">
      <div class="result-head">
        <div><p class="eyebrow">ESTADO DE CUOTAS</p><h2>${escapeHtml(data.student.name)}</h2><p>${escapeHtml(data.student.course)} · Ciclo ${escapeHtml(data.student.cycle)}</p></div>
      </div>
      <div class="month-grid">${data.months.map((entry) => {
        const month = MONTHS.find((item) => item.number === Number(entry.month));
        if (!month) return "";
        const paid = entry.paid === true;
        const amount = data.fee_amount_ars;
        return `<div class="month-item ${paid ? "is-paid" : "is-overdue"}"><span class="month-name">${month.name}</span><span class="month-state"><i class="status-dot"></i>${paid ? "Pago registrado" : "Pendiente"}</span><span class="month-amount">${formatCurrency(amount)}</span></div>`;
      }).join("")}</div>
      <p class="privacy-note"><span aria-hidden="true">ⓘ</span><span>Si ya realizaste un pago y todavía figura pendiente, aguardá la actualización o contactá a la cooperadora.</span></p>
    </div>`;
}

function renderAdminLoading(message = "Verificando el acceso…") {
  if (location.hash !== ADMIN_ROUTE) return;
  setNavigation(true);
  app.innerHTML = `<section class="page-shell admin-main"><p class="result-empty">${escapeHtml(message)}</p></section>`;
}

function renderAdminLogin(message = "") {
  if (location.hash !== ADMIN_ROUTE) return;
  setNavigation(true);
  app.innerHTML = `
    <section class="page-shell admin-main">
      <div class="admin-login">
        <p class="eyebrow">ACCESO RESTRINGIDO</p>
        <h1>Administración</h1>
        <p class="login-copy">Ingresá con la cuenta autorizada de la cooperadora.</p>
        ${message ? `<p class="login-error" role="alert">${escapeHtml(message)}</p>` : ""}
        <form id="login-form" class="login-form">
          <label>Correo electrónico<input name="email" type="email" autocomplete="username" required></label>
          <label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
          <button class="button button-primary" type="submit">Ingresar <span aria-hidden="true">→</span></button>
        </form>
      </div>
    </section>`;

  document.querySelector("#login-form").addEventListener("submit", loginAdmin);
}

async function loginAdmin(event) {
  event.preventDefault();
  const generation = routeGeneration;
  if (!db) return renderAdminLogin("La conexión con Supabase no está configurada.");
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  button.disabled = true;
  button.textContent = "Ingresando…";
  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (!isCurrentAdminRoute(generation)) return;
    if (error) {
      renderAdminLogin("No se pudo iniciar sesión. Revisá los datos o contactá al administrador.");
      return;
    }
    const authorized = await authorizeAdmin(data.user);
    if (!isCurrentAdminRoute(generation)) return;
    if (!authorized) {
      await db.auth.signOut();
      return renderAdminLogin("Esta cuenta no tiene permisos de administración.");
    }
    adminUser = data.user;
    await refreshAdmin(generation);
  } catch (error) {
    console.error("Falló el inicio de sesión administrativo.", error);
    renderAdminLogin("No se pudo conectar con el servicio de acceso.");
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = `Ingresar <span aria-hidden="true">→</span>`;
    }
  }
}

async function authorizeAdmin(user) {
  const { data, error } = await db
    .from("profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("No se pudo verificar el rol de administración.", error);
    throw error;
  }
  return data?.role === "admin";
}

async function initializeAdmin() {
  const generation = routeGeneration;
  setNavigation(true);
  if (!db) return renderAdminLogin("La conexión con Supabase no está configurada.");
  renderAdminLoading();
  try {
    const { data, error } = await db.auth.getSession();
    if (!isCurrentAdminRoute(generation)) return;
    if (error) throw error;
    if (!data.session) return renderAdminLogin();
    const authorized = await authorizeAdmin(data.session.user);
    if (!isCurrentAdminRoute(generation)) return;
    if (!authorized) {
      await db.auth.signOut();
      return renderAdminLogin("Esta cuenta no tiene permisos de administración.");
    }
    adminUser = data.session.user;
    await refreshAdmin(generation);
  } catch (error) {
    console.error("No se pudo validar la sesión administrativa.", error);
    if (isCurrentAdminRoute(generation)) {
      renderAdminLogin("No se pudo verificar la sesión. Intentá ingresar nuevamente.");
    }
  }
}

async function refreshAdmin(generation = routeGeneration) {
  if (!isCurrentAdminRoute(generation)) return;
  renderAdminLoading("Cargando alumnos y cuotas…");
  try {
    const [studentsResponse, feeResponse] = await Promise.all([
      db.from("students")
        .select("id, full_name, dni, course, cycle, is_active")
        .eq("cycle", cycle)
        .order("full_name"),
      db.from("annual_fees")
        .select("amount_ars")
        .eq("cycle", cycle)
        .maybeSingle()
    ]);
    if (!isCurrentAdminRoute(generation)) return;
    if (studentsResponse.error) throw studentsResponse.error;
    if (feeResponse.error) throw feeResponse.error;

    const students = studentsResponse.data ?? [];
    let payments = [];
    if (students.length) {
      const { data, error } = await db
        .from("payments")
        .select("id, student_id, month, amount_ars, paid_at")
        .in("student_id", students.map((student) => student.id));
      if (!isCurrentAdminRoute(generation)) return;
      if (error) throw error;
      payments = data ?? [];
    }

    adminData = {
      students,
      payments,
      fee: feeResponse.data?.amount_ars ?? null
    };
    renderAdminDashboard();
  } catch (error) {
    console.error("No se pudieron cargar los datos administrativos.", error);
    if (isCurrentAdminRoute(generation)) {
      renderSetupError("No se pudieron cargar los datos. Revisá las tablas y políticas RLS de Supabase.");
    }
  }
}

function renderAdminDashboard() {
  setNavigation(true);
  const params = new URLSearchParams(location.search);
  const search = params.get("q") || "";
  const showingInactive = params.get("bajas") === "1";
  const needle = search.toLocaleLowerCase("es");
  const activeStudents = adminData.students.filter((student) => student.is_active);
  const inactiveStudents = adminData.students.filter((student) => !student.is_active);
  const rosterStudents = showingInactive ? inactiveStudents : activeStudents;
  const paymentCounts = new Map();
  for (const payment of adminData.payments) {
    paymentCounts.set(payment.student_id, (paymentCounts.get(payment.student_id) ?? 0) + 1);
  }
  const filteredStudents = rosterStudents.filter((student) =>
    `${student.full_name} ${student.dni} ${student.course}`.toLocaleLowerCase("es").includes(needle)
  );
  const paidTotal = activeStudents.reduce((total, student) => total + (paymentCounts.get(student.id) ?? 0), 0);
  const expectedTotal = activeStudents.length * MONTHS.length;

  app.innerHTML = `
    <section class="page-shell admin-main">
      <div class="admin-top">
        <div><p class="eyebrow">PANEL DE GESTIÓN · CICLO ${cycle}</p><h1>Administración</h1></div>
        <div class="admin-tools">
          <input id="student-search" type="search" value="${escapeHtml(search)}" placeholder="Buscar alumno..." aria-label="Buscar alumno">
          <button class="button button-primary button-small" id="add-student" type="button"><span aria-hidden="true">＋</span> Agregar alumno</button>
          <button class="button button-quiet button-small" id="export-csv" type="button">Exportar CSV</button>
          <button class="button button-quiet button-small" id="sign-out" type="button">Salir</button>
        </div>
      </div>
      <div class="admin-overview">
        <div class="stat"><span class="stat-value">${activeStudents.length}</span><span class="stat-label">Alumnos activos</span></div>
        <div class="stat"><span class="stat-value">${paidTotal}<span class="stat-label"> / ${expectedTotal}</span></span><span class="stat-label">Cuotas registradas</span></div>
        <div class="stat"><span class="stat-value">${expectedTotal ? Math.round((paidTotal / expectedTotal) * 100) : 0}%</span><span class="stat-label">Cuotas pagadas</span></div>
      </div>
      <form id="fee-form" class="settings-row">
        <p><strong>Valor de la cuota</strong> <span>· Ciclo ${cycle}</span></p>
        <div class="fee-form"><label for="fee-value">Importe</label><input id="fee-value" type="number" min="0" step="500" value="${adminData.fee ?? ""}" required><button class="button button-quiet button-small" type="submit">Actualizar</button></div>
      </form>
      <div class="roster-heading">
        <h2>${showingInactive ? "Alumnos dados de baja" : "Alumnos activos"}</h2>
        <div class="roster-heading-tools">
          <span class="roster-count">${filteredStudents.length} ${filteredStudents.length === 1 ? "resultado" : "resultados"}</span>
          <button class="button button-quiet button-small" id="toggle-inactive" type="button">${showingInactive ? `Ver activos (${activeStudents.length})` : `Ver bajas (${inactiveStudents.length})`}</button>
        </div>
      </div>
      ${filteredStudents.length ? `<div class="table-wrap">
        <table class="roster">
          <thead><tr><th>Alumno</th><th>DNI</th><th>Año</th><th>Cuotas del ciclo</th><th></th></tr></thead>
          <tbody>${filteredStudents.map((student) => {
            const count = paymentCounts.get(student.id) ?? 0;
            return `<tr>
              <td><span class="roster-name">${escapeHtml(student.full_name)}</span><span class="roster-sub">${student.is_active ? (count === 10 ? "Al día" : `${10 - count} cuotas pendientes`) : "Dado de baja"}</span></td>
              <td>${escapeHtml(student.dni)}</td>
              <td>${escapeHtml(student.course)}</td>
              <td><span class="progress-line"><span class="progress-fill progress-${Math.min(count, 10)}"></span></span><span class="progress-copy">${count} / 10</span></td>
              <td><div class="row-actions"><button class="text-button" type="button" data-code="${escapeHtml(student.id)}">Código</button><button class="text-button" type="button" data-manage="${escapeHtml(student.id)}">Cuotas</button><button class="text-button" type="button" data-edit="${escapeHtml(student.id)}">Editar</button>${student.is_active
                ? `<button class="text-button" type="button" data-deactivate="${escapeHtml(student.id)}">Dar de baja</button>`
                : `<button class="text-button" type="button" data-reactivate="${escapeHtml(student.id)}">Reactivar</button><button class="text-button" type="button" data-delete-student="${escapeHtml(student.id)}">Eliminar definitivamente</button>`}</div></td>
            </tr>`;
          }).join("")}</tbody>
        </table>
      </div>` : `<p class="empty-roster">${search
        ? "No hay alumnos que coincidan con la búsqueda."
        : showingInactive
          ? "No hay alumnos dados de baja."
          : "Todavía no hay alumnos activos en este ciclo."}</p>`}
    </section>`;

  document.querySelector("#student-search").addEventListener("input", (event) => {
    const params = new URLSearchParams(location.search);
    const value = event.target.value.trim();
    if (value) params.set("q", value);
    else params.delete("q");
    replaceAdminUrl(params);
    const cursor = event.target.selectionStart;
    renderAdminDashboard();
    const input = document.querySelector("#student-search");
    input.focus();
    input.setSelectionRange(cursor, cursor);
  });
  document.querySelector("#toggle-inactive").addEventListener("click", () => {
    const updatedParams = new URLSearchParams(location.search);
    if (showingInactive) updatedParams.delete("bajas");
    else updatedParams.set("bajas", "1");
    replaceAdminUrl(updatedParams);
    renderAdminDashboard();
  });
  document.querySelector("#add-student").addEventListener("click", () => openStudentDialog());
  document.querySelector("#export-csv").addEventListener("click", exportAdminCsv);
  document.querySelector("#sign-out").addEventListener("click", () => {
    signOutAdmin().catch((error) => {
      console.error("No se pudo cerrar la sesión.", error);
      showToast("Ocurrió un error al cerrar la sesión.");
    });
  });
  document.querySelector("#fee-form").addEventListener("submit", (event) => {
    saveFee(event).catch((error) => {
      console.error("No se pudo actualizar el valor de cuota.", error);
      showToast("Ocurrió un error al guardar el valor.");
    });
  });
  app.querySelectorAll("[data-manage]").forEach((button) => button.addEventListener("click", () => openPaymentsDialog(button.dataset.manage)));
  app.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => openStudentDialog(button.dataset.edit)));
  app.querySelectorAll("[data-deactivate]").forEach((button) => button.addEventListener("click", () => {
    setStudentActive(button.dataset.deactivate, false).catch((error) => {
      console.error("No se pudo dar de baja al alumno.", error);
      showToast("Ocurrió un error al dar de baja al alumno.");
    });
  }));
  app.querySelectorAll("[data-reactivate]").forEach((button) => button.addEventListener("click", () => {
    setStudentActive(button.dataset.reactivate, true).catch((error) => {
      console.error("No se pudo reactivar al alumno.", error);
      showToast("Ocurrió un error al reactivar al alumno.");
    });
  }));
  app.querySelectorAll("[data-delete-student]").forEach((button) => button.addEventListener("click", () => {
    deleteInactiveStudent(button.dataset.deleteStudent).catch((error) => {
      console.error("No se pudo eliminar definitivamente al alumno.", error);
      showToast("Ocurrió un error al eliminar al alumno.");
    });
  }));
  app.querySelectorAll("[data-code]").forEach((button) => button.addEventListener("click", () => {
    generateFamilyCode(button.dataset.code).catch((error) => {
      console.error("No se pudo generar el código familiar.", error);
      showToast("Ocurrió un error al generar el código.");
    });
  }));
}

async function setStudentActive(studentId, isActive) {
  const student = adminData.students.find((item) => item.id === studentId);
  if (!student || !adminUser) return;
  const action = isActive ? "reactivar" : "dar de baja";
  const confirmation = isActive
    ? `¿Reactivar a ${student.full_name} en el padrón?`
    : `¿Dar de baja a ${student.full_name}? Se conservarán sus pagos y su código familiar; podrás reactivarlo después.`;
  if (!window.confirm(confirmation)) return;

  const { error } = await db.from("students").update({ is_active: isActive }).eq("id", studentId);
  if (error) {
    console.error(`No se pudo ${action} al alumno.`, error);
    return showToast(`No se pudo ${action} al alumno.`);
  }
  showToast(isActive ? "Alumno reactivado." : "Alumno dado de baja. Se conservaron sus datos.");
  await refreshAdmin();
}

async function deleteInactiveStudent(studentId) {
  const student = adminData.students.find((item) => item.id === studentId && !item.is_active);
  if (!student || !adminUser) return;
  const confirmation = window.confirm(
    `¿Eliminar definitivamente a ${student.full_name}? Se borrarán también sus pagos y su código familiar. Esta acción no se puede deshacer.`
  );
  if (!confirmation) return;

  const { data, error } = await db
    .from("students")
    .delete()
    .eq("id", studentId)
    .eq("is_active", false)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("No se pudo eliminar definitivamente al alumno.", error);
    return showToast("No se pudo eliminar al alumno. Revisá los permisos.");
  }
  if (!data) return showToast("No se eliminó: el alumno ya no está dado de baja o no existe.");

  showToast("Alumno, pagos y código familiar eliminados definitivamente.");
  await refreshAdmin();
}

async function signOutAdmin() {
  const { error } = await db.auth.signOut();
  if (error) {
    console.error("No se pudo cerrar la sesión.", error);
    return showToast("No se pudo cerrar la sesión.");
  }
  adminUser = null;
  adminData = { students: [], payments: [], fee: null };
  renderAdminLogin();
}

async function saveFee(event) {
  event.preventDefault();
  const amount = Number(document.querySelector("#fee-value").value);
  if (!Number.isSafeInteger(amount) || amount < 0) return showToast("Ingresá un importe válido en pesos.");
  const { error } = await db.from("annual_fees").upsert({
    cycle,
    amount_ars: amount,
    updated_at: new Date().toISOString(),
    updated_by: adminUser.id
  }, { onConflict: "cycle" });
  if (error) {
    console.error("No se pudo guardar el valor de cuota.", error);
    return showToast("No se pudo actualizar el valor. Revisá los permisos.");
  }
  showToast("Valor de cuota actualizado.");
  await refreshAdmin();
}

function openStudentDialog(studentId) {
  const student = adminData.students.find((item) => item.id === studentId);
  document.querySelector("#student-dialog-title").textContent = student ? "Editar alumno" : "Agregar alumno";
  document.querySelector("#student-id").value = student ? student.id : "";
  document.querySelector("#student-name").value = student ? student.full_name : "";
  document.querySelector("#student-dni").value = student ? student.dni : "";
  document.querySelector("#student-course").value = student ? student.course : "";
  studentDialog.showModal();
}

async function saveStudent(event) {
  event.preventDefault();
  const id = document.querySelector("#student-id").value;
  const fullName = document.querySelector("#student-name").value.trim();
  const dni = normalizedDni(document.querySelector("#student-dni").value);
  const course = document.querySelector("#student-course").value.trim();
  if (!/^\d{7,9}$/.test(dni)) return showToast("El DNI debe tener entre 7 y 9 números.");
  if (!SCHOOL_YEARS.includes(course)) return showToast("Seleccioná un año válido.");

  const values = { full_name: fullName, dni, course, cycle };
  const result = id
    ? await db.from("students").update(values).eq("id", id)
    : await db.from("students").insert(values);
  if (result.error) {
    console.error("No se pudo guardar el alumno.", result.error);
    return showToast(result.error.code === "23505"
      ? "Ya existe un alumno con ese DNI para este ciclo."
      : "No se pudo guardar el alumno. Revisá los permisos.");
  }

  studentDialog.close();
  showToast(id ? "Alumno actualizado." : "Alumno agregado.");
  await refreshAdmin();
}

function openPaymentsDialog(studentId) {
  activeStudentId = studentId;
  renderPaymentsDialog();
  paymentsDialog.showModal();
}

function renderPaymentsDialog() {
  const student = adminData.students.find((item) => item.id === activeStudentId);
  if (!student) return paymentsDialog.close();
  document.querySelector("#payments-dialog-title").textContent = student.full_name;
  document.querySelector("#payments-dialog-subtitle").textContent = `${student.course} · DNI ${student.dni}`;
  document.querySelector("#payments-list").innerHTML = MONTHS.map((month) => {
    const payment = adminData.payments.find((item) => item.student_id === student.id && item.month === month.number);
    const paid = Boolean(payment);
    return `<div class="payment-row">
      <span class="month-name">${month.name}</span>
      <span class="payment-amount">${formatCurrency(paid ? payment.amount_ars : adminData.fee)}</span>
      <button class="payment-toggle" type="button" data-payment="${month.number}" aria-pressed="${paid}" ${!paid && adminData.fee === null ? "disabled" : ""}>${paid ? "✓ Pagado" : "Marcar pago"}</button>
    </div>`;
  }).join("");
  document.querySelector("#payments-list").querySelectorAll("[data-payment]").forEach((button) => {
    button.addEventListener("click", () => {
      togglePayment(student.id, Number(button.dataset.payment)).catch((error) => {
        console.error("No se pudo actualizar el pago.", error);
        showToast("Ocurrió un error al actualizar el pago.");
      });
    });
  });
}

async function togglePayment(studentId, month) {
  if (!adminUser || !MONTHS.some((item) => item.number === month)) return;
  const existing = adminData.payments.find((payment) => payment.student_id === studentId && payment.month === month);
  if (!existing && adminData.fee === null) return showToast("Configurá el valor de la cuota antes de registrar pagos.");
  const result = existing
    ? await db.from("payments").delete().eq("id", existing.id)
    : await db.from("payments").insert({
      student_id: studentId,
      month,
      amount_ars: adminData.fee,
      recorded_by: adminUser.id
    });
  if (result.error) {
    console.error("No se pudo actualizar el pago.", result.error);
    return showToast("No se pudo actualizar el pago. Revisá los permisos.");
  }
  await refreshAdmin();
  renderPaymentsDialog();
  showToast(`Pago de ${MONTHS.find((item) => item.number === month).name} actualizado.`);
}

async function generateFamilyCode(studentId) {
  if (!adminUser || !crypto?.getRandomValues || !crypto?.subtle) {
    return showToast("Este navegador no permite generar un código seguro.");
  }
  const code = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const codeHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const { error } = await db.from("family_access_codes").upsert({
    student_id: studentId,
    code_hash: codeHash,
    active: true,
    updated_at: new Date().toISOString()
  }, { onConflict: "student_id" });
  if (error) {
    console.error("No se pudo guardar el código familiar.", error);
    return showToast("No se pudo generar el código. Revisá los permisos.");
  }
  document.querySelector("#generated-code").value = code;
  codeDialog.showModal();
}

document.querySelector("#student-form").addEventListener("submit", (event) => {
  saveStudent(event).catch((error) => {
    console.error("No se pudo guardar el alumno.", error);
    showToast("Ocurrió un error al guardar el alumno.");
  });
});

document.querySelector("#copy-code").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector("#generated-code").value);
    showToast("Código copiado.");
  } catch (error) {
    console.error("No se pudo copiar el código.", error);
    showToast("No se pudo copiar. Seleccioná el código y copialo manualmente.");
  }
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

codeDialog.addEventListener("close", () => {
  document.querySelector("#generated-code").value = "";
});

function handleRouteChange() {
  routeGeneration += 1;
  if (location.hash === ADMIN_ROUTE) initializeAdmin();
  else renderFamily();
}

window.addEventListener("hashchange", handleRouteChange);
handleRouteChange();
