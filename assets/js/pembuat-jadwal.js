
(function () {
  "use strict";

  const supabase = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  const academicYearInput = $("academicYear");
  const semesterInput = $("semester");
  const loadButton = $("loadAssignmentsButton");
  const generateButton = $("generateButton");
  const tableBody = $("assignmentTableBody");
  const summary = $("scheduleSummary");

  let assignments = [];

  function showMessage(message, type = "info") {
    if (!summary) return;

    summary.textContent = message;
    summary.style.color =
      type === "error" ? "#b42318" :
      type === "success" ? "#18794e" : "#555";
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function getDuplicateGroups(data) {
    const groups = new Map();

    data.forEach((item) => {
      const key = `${item.class_id}|${item.subject_id}`;

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });

    return groups;
  }

  function updateSummary() {
    const selected = assignments.filter(
      (item) => item.includeInSchedule
    );

    const groups = getDuplicateGroups(assignments);

    const unresolved = [...groups.values()].filter((group) =>
      group.length > 1 &&
      !group.some((item) => item.includeInSchedule)
    ).length;

    const meetings = selected.reduce(
      (total, item) => total + Number(item.hours_per_week || 0),
      0
    );

    showMessage(
      `Total penugasan: ${assignments.length}. ` +
      `Dipilih: ${selected.length}. ` +
      `Kebutuhan: ${meetings} pertemuan/minggu. ` +
      (unresolved
        ? `${unresolved} kelompok penugasan ganda belum diputuskan.`
        : "Pemeriksaan pemilihan selesai."),
      unresolved ? "error" : "success"
    );

    // Generator belum diaktifkan pada tahap ini.
    if (generateButton) generateButton.disabled = true;
  }

  function renderAssignments() {
    if (!tableBody) return;

    if (!assignments.length) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="6">Belum ada data penugasan.</td>
        </tr>
      `;
      return;
    }

    const groups = getDuplicateGroups(assignments);

    tableBody.innerHTML = assignments.map((item, index) => {
      const key = `${item.class_id}|${item.subject_id}`;
      const group = groups.get(key);
      const duplicate = group.length > 1;

      let status = "Siap diperiksa";

      if (
        !item.teacher?.full_name ||
        !item.class?.class_name ||
        !item.subject?.subject_name
      ) {
        status = "Data relasi tidak lengkap";
      } else if (
        !Number.isInteger(item.hours_per_week) ||
        item.hours_per_week <= 0
      ) {
        status = "Jumlah pertemuan tidak valid";
      } else if (duplicate) {
        status = "Periksa penugasan ganda";
      }

      const invalid =
        !item.teacher?.full_name ||
        !item.class?.class_name ||
        !item.subject?.subject_name ||
        !Number.isInteger(item.hours_per_week) ||
        item.hours_per_week <= 0;

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHTML(item.teacher?.full_name || "-")}</td>
          <td>${escapeHTML(item.class?.class_name || "-")}</td>
          <td>${escapeHTML(item.subject?.subject_name || "-")}</td>
          <td>${escapeHTML(item.hours_per_week)}</td>
          <td>
            <div>${escapeHTML(status)}</div>
            <label style="display:block;margin-top:6px;">
              <input
                type="checkbox"
                data-assignment-id="${escapeHTML(item.id)}"
                ${item.includeInSchedule ? "checked" : ""}
                ${invalid ? "disabled" : ""}
              >
              Gunakan penugasan ini
            </label>
          </td>
        </tr>
      `;
    }).join("");

    updateSummary();
  }

  async function loadAssignments() {
    if (!supabase) {
      showMessage("Koneksi Supabase tidak ditemukan.", "error");
      return;
    }

    const academicYear = academicYearInput?.value.trim();
    const semester = semesterInput?.value;

    if (!academicYear || !semester) {
      showMessage("Tahun pelajaran dan semester wajib diisi.", "error");
      return;
    }

    loadButton.disabled = true;
    generateButton.disabled = true;
    showMessage("Sedang membaca data penugasan...");

    try {
      const { data, error } = await supabase
        .from("teaching_assignments")
        .select(`
          id,
          teacher_id,
          class_id,
          subject_id,
          hours_per_week,
          academic_year,
          semester,
          teacher:teachers (
            full_name,
            employment_status
          ),
          class:classes (
            id,
            class_name,
            grade_level,
            program_name,
            academic_year
          ),
          subject:subjects (
            subject_name,
            subject_code
          )
        `)
        .eq("academic_year", academicYear)
        .eq("semester", semester);

      if (error) throw error;

      assignments = (data || []).map((item) => ({
        ...item,
        includeInSchedule: false
      }));

      const groups = getDuplicateGroups(assignments);

      // Penugasan yang tidak terindikasi ganda dipilih otomatis.
      groups.forEach((group) => {
        if (group.length === 1) {
          const item = group[0];

          const valid =
            item.teacher?.full_name &&
            item.class?.class_name &&
            item.subject?.subject_name &&
            Number.isInteger(item.hours_per_week) &&
            item.hours_per_week > 0;

          item.includeInSchedule = Boolean(valid);
        }
      });

      renderAssignments();

      const duplicateCount = [...groups.values()]
        .filter((group) => group.length > 1).length;

      if (duplicateCount > 0) {
        showMessage(
          `Data berhasil dibaca. Ada ${duplicateCount} kelompok ` +
          "penugasan ganda. Pilih penugasan yang benar secara manual.",
          "error"
        );
      } else {
        showMessage(
          `Data berhasil dibaca: ${assignments.length} penugasan.`,
          "success"
        );
      }

    } catch (error) {
      console.error("Gagal membaca penugasan:", error);

      assignments = [];

      tableBody.innerHTML = `
        <tr>
          <td colspan="6">Gagal membaca data penugasan.</td>
        </tr>
      `;

      showMessage(
        error.message || "Terjadi kesalahan saat membaca data.",
        "error"
      );

    } finally {
      loadButton.disabled = false;
      generateButton.disabled = true;
    }
  }

  if (tableBody) {
    tableBody.addEventListener("change", (event) => {
      const checkbox = event.target;

      if (
        !checkbox.matches(
          'input[type="checkbox"][data-assignment-id]'
        )
      ) return;

      const item = assignments.find(
        (assignment) =>
          assignment.id === checkbox.dataset.assignmentId
      );

      if (!item) return;

      item.includeInSchedule = checkbox.checked;
      updateSummary();
    });
  }

  if (loadButton) {
    loadButton.addEventListener("click", loadAssignments);
  }

  if (generateButton) {
    generateButton.disabled = true;
  }

})();
