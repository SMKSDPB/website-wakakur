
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

  function normalizeName(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .trim();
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

  function renderAssignments(data) {
    if (!tableBody) return;

    if (!data.length) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="6">Belum ada data penugasan.</td>
        </tr>
      `;
      return;
    }

    const duplicateGroups = new Map();

    data.forEach((item) => {
      const key = [
        item.class_id,
        item.subject_id
      ].join("|");

      if (!duplicateGroups.has(key)) {
        duplicateGroups.set(key, []);
      }

      duplicateGroups.get(key).push(item);
    });

    tableBody.innerHTML = data.map((item, index) => {
      const key = `${item.class_id}|${item.subject_id}`;
      const group = duplicateGroups.get(key);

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
      } else if (group.length > 1) {
        status = "Periksa kemungkinan penugasan ganda";
      }

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHTML(item.teacher?.full_name || "-")}</td>
          <td>${escapeHTML(item.class?.class_name || "-")}</td>
          <td>${escapeHTML(item.subject?.subject_name || "-")}</td>
          <td>${escapeHTML(item.hours_per_week)}</td>
          <td>${escapeHTML(status)}</td>
        </tr>
      `;
    }).join("");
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

      assignments = data || [];

      // Periksa kelas dengan nama yang berpotensi sama.
      const classNames = new Map();

      assignments.forEach((item) => {
        const name = normalizeName(item.class?.class_name);

        if (!name) return;

        if (!classNames.has(name)) {
          classNames.set(name, new Set());
        }

        classNames.get(name).add(item.class_id);
      });

      const duplicateClasses = [...classNames.values()]
        .filter((ids) => ids.size > 1).length;

      renderAssignments(assignments);

      const totalMeetings = assignments.reduce(
        (total, item) => total + (Number(item.hours_per_week) || 0),
        0
      );

      let message =
        `Data ditemukan: ${assignments.length} penugasan. ` +
        `Total kebutuhan: ${totalMeetings} pertemuan per minggu.`;

      if (duplicateClasses > 0) {
        message +=
          ` Peringatan: ditemukan ${duplicateClasses} kelompok nama kelas yang berpotensi ganda.`;
      }

      if (assignments.length > 0) {
        message +=
          " Data berhasil dibaca. Generator jadwal belum diaktifkan.";
      }

      showMessage(
        message,
        duplicateClasses > 0 ? "error" : "success"
      );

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

  if (loadButton) {
    loadButton.addEventListener("click", loadAssignments);
  }

  if (generateButton) {
    generateButton.disabled = true;
  }

})();
