
(function () {
  "use strict";

  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  const yearInput = $("academicYear");
  const semesterInput = $("semester");
  const loadButton = $("loadAssignmentsButton");
  const generateButton = $("generateButton");
  const assignmentBody = $("assignmentTableBody");
  const matrixContainer = $("scheduleMatrixContainer");
  const statusBox = $("statusMessage");
  const summaryBox = $("scheduleSummary");
  const selectAllButton = $("selectAllAssignmentsButton");
    // KONTROL EKSPOR JADWAL
  const exportClassSelection = $("exportClassSelection");
  const selectAllExportButton = $("selectAllExportClassesButton");
  const clearExportButton = $("clearExportClassesButton");

  const downloadWordButton = $("downloadWordButton");
  const downloadPdfButton = $("downloadPdfButton");
  const downloadExcelButton = $("downloadExcelButton");

  let selectedExportClasses = new Set();

  const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"];

  const BLOCKS = [
    { start: "07:30", end: "09:00", label: "07.30–09.00" },
    { start: "09:15", end: "10:45", label: "09.15–10.45" },
    { start: "11:00", end: "12:30", label: "11.00–12.30" }
  ];

  const MAX_TEACHER_BLOCKS_PER_DAY = 2;
  const SEARCH_LIMIT = 500000;

  let assignments = [];
  let publishedSchedules = [];
  let previewSchedules = [];
  let assignmentsChecked = false;

  function message(text, type = "info") {
    statusBox.textContent = text;
    statusBox.style.color =
      type === "error" ? "#b42318" :
      type === "success" ? "#18794e" : "#555";
  }

  function summary(text) {
    summaryBox.textContent = text;
      // RESET PILIHAN KELAS EKSPOR
  function resetExportSelection() {
    selectedExportClasses.clear();

    exportClassSelection.innerHTML =
      "<p>Belum ada jadwal yang dapat dipilih.</p>";

    selectAllExportButton.disabled = true;
    clearExportButton.disabled = true;

    downloadWordButton.disabled = true;
    downloadPdfButton.disabled = true;
    downloadExcelButton.disabled = true;
  }

  // MENAMPILKAN DAFTAR KELAS YANG MEMILIKI JADWAL
  function renderExportClassSelection() {
    selectedExportClasses.clear();

    const classes = [
      ...new Set(
        previewSchedules.map(item => item.class_name)
      )
    ];

    const classOrder = [
      "X PH",
      "X ULP",
      "XI PH",
      "XI ULP",
      "XII PH",
      "XII ULP"
    ];

    classes.sort((a, b) => {
      const indexA = classOrder.indexOf(a);
      const indexB = classOrder.indexOf(b);

      if (indexA === -1 && indexB === -1) {
        return a.localeCompare(b);
      }

      if (indexA === -1) return 1;
      if (indexB === -1) return -1;

      return indexA - indexB;
    });

    if (!classes.length) {
      resetExportSelection();
      return;
    }

    // Secara default seluruh kelas yang tersedia dipilih.
    classes.forEach(className => {
      selectedExportClasses.add(className);
    });

    exportClassSelection.innerHTML = classes.map(className => `
      <label style="
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin: 6px 16px 6px 0;
        cursor: pointer;
      ">
        <input
          type="checkbox"
          class="export-class-checkbox"
          data-class="${escapeHTML(className)}"
          checked
        >
        <span>${escapeHTML(className)}</span>
      </label>
    `).join("");

    exportClassSelection
      .querySelectorAll(".export-class-checkbox")
      .forEach(checkbox => {
        checkbox.addEventListener("change", () => {
          const className = checkbox.dataset.class;

          if (checkbox.checked) {
            selectedExportClasses.add(className);
          } else {
            selectedExportClasses.delete(className);
          }

          updateExportSelectionButtons();
        });
      });

    updateExportSelectionButtons();
  }

  // MEMPERBARUI STATUS TOMBOL
  function updateExportSelectionButtons() {
    const checkboxes = exportClassSelection.querySelectorAll(
      ".export-class-checkbox"
    );

    const hasClasses = checkboxes.length > 0;
    const hasSelection = selectedExportClasses.size > 0;

    selectAllExportButton.disabled = !hasClasses;
    clearExportButton.disabled = !hasSelection;

    // Tombol unduhan akan diaktifkan setelah fungsi
    // ekspor Word, PDF, dan Excel selesai dipasang.
    downloadWordButton.disabled = true;
    downloadPdfButton.disabled = true;
    downloadExcelButton.disabled = true;
  }

  // PILIH SEMUA KELAS
  function selectAllExportClasses() {
    exportClassSelection
      .querySelectorAll(".export-class-checkbox")
      .forEach(checkbox => {
        checkbox.checked = true;
        selectedExportClasses.add(checkbox.dataset.class);
      });

    updateExportSelectionButtons();
  }

  // BATALKAN SEMUA PILIHAN
  function clearExportClasses() {
    exportClassSelection
      .querySelectorAll(".export-class-checkbox")
      .forEach(checkbox => {
        checkbox.checked = false;
      });

    selectedExportClasses.clear();

    updateExportSelectionButtons();
  }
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

  function normalizeName(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .trim();
  }

  function getClassLevel(className) {
    const name = String(className || "")
      .trim()
      .toUpperCase();

    if (/^XII(?:\s|$)/.test(name)) return "XII";
    if (/^XI(?:\s|$)/.test(name)) return "XI";
    if (/^X(?:\s|$)/.test(name)) return "X";

    return null;
  }

  function getClassBlockLimit(className) {
    const level = getClassLevel(className);

    if (level === "X" || level === "XI") return 14;
    if (level === "XII") return 15;

    return null;
  }

  function relation(value) {
    return Array.isArray(value) ? value[0] : value;
  }

  function duplicateGroups(data) {
    const groups = new Map();

    data.forEach((item) => {
      const key = `${item.class_id}|${item.subject_id}`;

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });

    return groups;
  }

  function getSelectedAssignments() {
    return assignments.filter((item) => item.includeInSchedule);
  }

  function validateSelection() {
    const selected = getSelectedAssignments();
    const groups = duplicateGroups(assignments);

    for (const group of groups.values()) {
      if (group.length > 1) {
        const count = group.filter(
          (item) => item.includeInSchedule
        ).length;

        if (count !== 1) {
          return "Setiap kelompok penugasan ganda harus memiliki tepat satu pilihan.";
        }
      }
    }

    if (!selected.length) {
      return "Belum ada penugasan yang dipilih.";
    }

    for (const item of selected) {
      if (
        !item.teacher_id ||
        !item.class_id ||
        !item.subject_id ||
        !item.teacher?.full_name ||
        !item.class?.class_name ||
        !item.subject?.subject_name
      ) {
        return "Ada penugasan dengan data relasi tidak lengkap.";
      }

      if (!getClassBlockLimit(item.class.class_name)) {
        return `Tingkat kelas tidak dikenali: ${item.class.class_name}.`;
      }

      const jp = Number(item.hours_per_week);

      if (!Number.isInteger(jp) || jp <= 0) {
        return `Jumlah JP tidak valid pada mata pelajaran ${item.subject.subject_name}.`;
      }

      if (jp % 2 !== 0) {
        return `Jumlah JP ${item.subject.subject_name} adalah ${jp}. Sistem ini memerlukan jumlah JP genap karena satu blok berdurasi 2 JP.`;
      }
    }

    const classNames = new Map();

    selected.forEach((item) => {
      const name = normalizeName(item.class.class_name);

      if (!classNames.has(name)) {
        classNames.set(name, new Set());
      }

      classNames.get(name).add(item.class_id);
    });

    for (const ids of classNames.values()) {
      if (ids.size > 1) {
        return "Ada dua ID kelas dengan nama yang sama. Periksa data kelas.";
      }
    }

    return null;
  }

  function updateSelectionStatus() {
    const selected = getSelectedAssignments();
    const error = validateSelection();

    const totalJP = selected.reduce(
      (total, item) => total + Number(item.hours_per_week || 0),
      0
    );

    generateButton.disabled =
      Boolean(error) || !assignmentsChecked;

    if (error) {
      message(error, "error");
    } else {
      message(
        `Total penugasan: ${assignments.length}. Dipilih: ${selected.length}. Kebutuhan: ${totalJP} JP atau ${totalJP / 2} blok per minggu.`,
        "success"
      );
    }
  }

  function renderAssignments() {
    assignmentBody.innerHTML = "";

    if (!assignments.length) {
      assignmentBody.innerHTML =
        '<tr><td colspan="6">Tidak ada penugasan ditemukan.</td></tr>';
      return;
    }

    assignments.forEach((item, index) => {
      const row = document.createElement("tr");

      row.innerHTML = `
        <td>${index + 1}</td>
        <td>${escapeHTML(item.teacher?.full_name)}</td>
        <td>${escapeHTML(item.class?.class_name)}</td>
        <td>${escapeHTML(item.subject?.subject_name)}</td>
        <td>${Number(item.hours_per_week || 0)} JP</td>
        <td>
          <input
            type="checkbox"
            class="assignment-checkbox"
            data-id="${escapeHTML(item.id)}"
            ${item.includeInSchedule ? "checked" : ""}
          >
        </td>
      `;

      assignmentBody.appendChild(row);
    });

    assignmentBody
      .querySelectorAll(".assignment-checkbox")
      .forEach((checkbox) => {
        checkbox.addEventListener("change", () => {
          const item = assignments.find(
            (entry) => entry.id === checkbox.dataset.id
          );

          if (!item) return;

          item.includeInSchedule = checkbox.checked;

          previewSchedules = [];
          matrixContainer.innerHTML =
            "<p>Simulasi perlu dibuat ulang setelah perubahan pilihan.</p>";

          summary("Simulasi perlu dibuat ulang setelah perubahan pilihan.");

          updateSelectionStatus();
        });
      });
  }

  // PILIH SEMUA PENUGASAN
  function selectAllAssignments() {
    if (!assignmentsChecked) {
      message("Periksa data penugasan terlebih dahulu.", "error");
      return;
    }

    const groups = duplicateGroups(assignments);

    groups.forEach((group) => {
      if (group.length === 1) {
        group[0].includeInSchedule = true;
        return;
      }

      const selectedCount = group.filter(
        (item) => item.includeInSchedule
      ).length;

      // Pertahankan pilihan manual yang sudah valid.
      // Jangan menentukan guru secara otomatis pada penugasan ganda.
      if (selectedCount === 1) return;

      group.forEach((item) => {
        item.includeInSchedule = false;
      });
    });

    previewSchedules = [];
    matrixContainer.innerHTML =
      "<p>Simulasi perlu dibuat ulang setelah perubahan pilihan.</p>";

    summary("Pilihan penugasan diperbarui.");

    renderAssignments();
    updateSelectionStatus();
  }

  async function loadAssignments() {
    if (!db) {
      message("Koneksi Supabase tidak ditemukan.", "error");
      return;
    }

    const academicYear = yearInput.value.trim();
    const semester = semesterInput.value;

    if (!/^\d{4}\/\d{4}$/.test(academicYear) || !semester) {
      message("Format tahun pelajaran harus YYYY/YYYY dan semester wajib dipilih.", "error");
      return;
    }

    loadButton.disabled = true;
    generateButton.disabled = true;

    assignments = [];
    publishedSchedules = [];
    previewSchedules = [];
    assignmentsChecked = false;
        resetExportSelection();

    assignmentBody.innerHTML = "";
    matrixContainer.innerHTML = "";

    summary("Memuat data penugasan...");
    message("Mengambil data dari Supabase...");

    try {
      const { data, error } = await db
        .from("teaching_assignments")
        .select(`
          id,
          teacher_id,
          class_id,
          subject_id,
          hours_per_week,
          academic_year,
          semester,
          teacher:teachers(full_name, employment_status),
          class:classes(id, class_name, grade_level, program_name, academic_year),
          subject:subjects(subject_name, subject_code)
        `)
        .eq("academic_year", academicYear)
        .eq("semester", semester);

      if (error) throw error;

      assignments = (data || []).map((item) => ({
        ...item,
        includeInSchedule: false
      }));

      renderAssignments();

      assignmentsChecked = true;
      updateSelectionStatus();

      if (!assignments.length) {
        message(
          "Tidak ditemukan penugasan pada tahun pelajaran dan semester tersebut.",
          "error"
        );
      }

      summary(`Ditemukan ${assignments.length} data penugasan.`);

    } catch (error) {
      console.error(error);
      message("Gagal memuat penugasan: " + error.message, "error");
      summary("Pemuatan data gagal.");
      assignmentsChecked = false;
    } finally {
      loadButton.disabled = false;
    }
  }

  function getSlot(dayIndex, blockIndex) {
    return `${dayIndex}-${blockIndex}`;
  }

  function buildSimulation() {
    const selected = getSelectedAssignments();
    const slots = [];

    DAYS.forEach((day, dayIndex) => {
      BLOCKS.forEach((block, blockIndex) => {
        slots.push({
          day,
          dayIndex,
          block,
          blockIndex,
          key: getSlot(dayIndex, blockIndex)
        });
      });
    });

    const state = {
      teacherBusy: new Set(),
      classBusy: new Set(),
      classSubjectDay: new Set(),
      teacherDayCount: new Map(),
      classBlockCount: new Map(),
      teacherDaySlots: new Map(),
      schedules: [],
      usedSearch: 0
    };

    const publishedByAssignment = new Map();

    function increment(map, key) {
      map.set(key, (map.get(key) || 0) + 1);
    }

    function decrement(map, key) {
      const value = map.get(key) || 0;

      if (value <= 1) {
        map.delete(key);
      } else {
        map.set(key, value - 1);
      }
    }

    function addLockedSchedule(schedule) {
      const assignment = relation(schedule.assignment);

      if (!assignment) {
        throw new Error(
          `Jadwal terpublikasi ${schedule.id || ""} tidak memiliki relasi penugasan. Periksa relasi database dan kebijakan RLS.`
        );
      }

      if (
        !assignment.teacher_id ||
        !assignment.class_id ||
        !assignment.subject_id
      ) {
        throw new Error(
          "Jadwal terpublikasi memiliki data penugasan yang tidak lengkap."
        );
      }

      const dayIndex = DAYS.indexOf(schedule.day_name);

      const blockIndex = BLOCKS.findIndex(
        (block) =>
          block.start === String(schedule.start_time).slice(0, 5) &&
          block.end === String(schedule.end_time).slice(0, 5)
      );

      if (dayIndex < 0 || blockIndex < 0) {
        throw new Error(
          `Jadwal terpublikasi berada di luar blok waktu yang ditentukan: ${schedule.day_name} ${schedule.start_time}.`
        );
      }

      const className = assignment.class?.class_name;
      const classLevel = getClassLevel(className);
      const classLimit = getClassBlockLimit(className);

      if (!classLimit) {
        throw new Error(
          `Tingkat kelas pada jadwal terpublikasi tidak dikenali: ${className || "Tidak diketahui"}.`
        );
      }

      if (
        schedule.day_name === "Jumat" &&
        blockIndex === 2 &&
        (classLevel === "X" || classLevel === "XI")
      ) {
        throw new Error(
          `Jadwal terpublikasi melanggar ketentuan Pramuka: kelas ${className} menggunakan Jumat pukul 11.00–12.30. Jadwal tidak diubah.`
        );
      }

      const teacherId = assignment.teacher_id;
      const classId = assignment.class_id;
      const subjectId = assignment.subject_id;

      const slotKey = getSlot(dayIndex, blockIndex);
      const teacherKey = `${teacherId}|${slotKey}`;
      const classKey = `${classId}|${slotKey}`;
      const subjectDayKey = `${classId}|${subjectId}|${dayIndex}`;
      const teacherDayKey = `${teacherId}|${dayIndex}`;

      if (
        state.teacherBusy.has(teacherKey) ||
        state.classBusy.has(classKey) ||
        state.classSubjectDay.has(subjectDayKey)
      ) {
        throw new Error(
          `Benturan ditemukan pada jadwal terpublikasi: ${className || classId}, ${schedule.day_name}.`
        );
      }

      const teacherDailyCount =
        state.teacherDayCount.get(teacherDayKey) || 0;

      if (teacherDailyCount >= MAX_TEACHER_BLOCKS_PER_DAY) {
        throw new Error(
          `Guru ${assignment.teacher?.full_name || teacherId} memiliki lebih dari 2 blok mengajar pada hari ${schedule.day_name}.`
        );
      }

      state.teacherBusy.add(teacherKey);
      state.classBusy.add(classKey);
      state.classSubjectDay.add(subjectDayKey);

      increment(state.teacherDayCount, teacherDayKey);
      increment(state.classBlockCount, classId);

      if (!state.teacherDaySlots.has(teacherDayKey)) {
        state.teacherDaySlots.set(teacherDayKey, new Set());
      }

      state.teacherDaySlots.get(teacherDayKey).add(blockIndex);

      state.schedules.push({
        assignment_id: schedule.assignment_id,
        teacher_id: teacherId,
        teacher_name: assignment.teacher?.full_name || "-",
        class_id: classId,
        class_name: className || "-",
        subject_id: subjectId,
        subject_name: assignment.subject?.subject_name || "-",
        day: schedule.day_name,
        dayIndex,
        blockIndex,
        start_time: BLOCKS[blockIndex].start,
        end_time: BLOCKS[blockIndex].end,
        published: true
      });

      if (!publishedByAssignment.has(schedule.assignment_id)) {
        publishedByAssignment.set(schedule.assignment_id, []);
      }

      publishedByAssignment.get(schedule.assignment_id).push(schedule);
    }

    publishedSchedules.forEach(addLockedSchedule);

    for (const [classId, count] of state.classBlockCount.entries()) {
      const existingSchedule = state.schedules.find(
        (item) => item.class_id === classId
      );

      const className = existingSchedule?.class_name || classId;
      const limit = getClassBlockLimit(className);

      if (!limit || count > limit) {
        throw new Error(
          `Kelas ${className} sudah memiliki ${count} blok terpublikasi. Kapasitas maksimal ${limit || "tidak diketahui"} blok per minggu.`
        );
      }
    }

    const tasks = [];

    selected.forEach((item) => {
      const existing = publishedByAssignment.get(item.id) || [];
      const expectedBlocks = Number(item.hours_per_week) / 2;

      if (existing.length > expectedBlocks) {
        throw new Error(
          `Jadwal terpublikasi mata pelajaran ${item.subject.subject_name} melebihi kebutuhan ${expectedBlocks} blok per minggu.`
        );
      }

      const remaining = expectedBlocks - existing.length;

      for (let i = 0; i < remaining; i++) {
        tasks.push({
          assignment: item,
          meeting: i + 1,
          expectedBlocks
        });
      }
    });

    const projectedClassDemand = new Map(state.classBlockCount);

    tasks.forEach((task) => {
      const classId = task.assignment.class_id;
      increment(projectedClassDemand, classId);
    });

    for (const [classId, count] of projectedClassDemand.entries()) {
      const selectedAssignment = selected.find(
        (item) => item.class_id === classId
      );

      const existingSchedule = state.schedules.find(
        (item) => item.class_id === classId
      );

      const className =
        selectedAssignment?.class?.class_name ||
        existingSchedule?.class_name ||
        classId;

      const limit = getClassBlockLimit(className);

      if (!limit || count > limit) {
        throw new Error(
          `Kebutuhan kelas ${className} mencapai ${count} blok per minggu. Kapasitas maksimal ${limit || "tidak diketahui"} blok.`
        );
      }
    }

    function canPlace(task, slot) {
      const item = task.assignment;

      const classLevel = getClassLevel(item.class.class_name);
      const classLimit = getClassBlockLimit(item.class.class_name);

      if (
        slot.day === "Jumat" &&
        slot.blockIndex === 2 &&
        (classLevel === "X" || classLevel === "XI")
      ) {
        return false;
      }

      if (
        !classLimit ||
        (state.classBlockCount.get(item.class_id) || 0) >= classLimit
      ) {
        return false;
      }

      const teacherKey = `${item.teacher_id}|${slot.key}`;
      const classKey = `${item.class_id}|${slot.key}`;
      const subjectDayKey =
        `${item.class_id}|${item.subject_id}|${slot.dayIndex}`;
      const teacherDayKey = `${item.teacher_id}|${slot.dayIndex}`;

      if (state.teacherBusy.has(teacherKey)) return false;
      if (state.classBusy.has(classKey)) return false;
      if (state.classSubjectDay.has(subjectDayKey)) return false;

      if (
        (state.teacherDayCount.get(teacherDayKey) || 0) >=
        MAX_TEACHER_BLOCKS_PER_DAY
      ) {
        return false;
      }

      return true;
    }

    function place(task, slot) {
      const item = task.assignment;

      const teacherKey = `${item.teacher_id}|${slot.key}`;
      const classKey = `${item.class_id}|${slot.key}`;
      const subjectDayKey =
        `${item.class_id}|${item.subject_id}|${slot.dayIndex}`;
      const teacherDayKey = `${item.teacher_id}|${slot.dayIndex}`;

      state.teacherBusy.add(teacherKey);
      state.classBusy.add(classKey);
      state.classSubjectDay.add(subjectDayKey);

      increment(state.teacherDayCount, teacherDayKey);
      increment(state.classBlockCount, item.class_id);

      if (!state.teacherDaySlots.has(teacherDayKey)) {
        state.teacherDaySlots.set(teacherDayKey, new Set());
      }

      state.teacherDaySlots.get(teacherDayKey).add(slot.blockIndex);

      state.schedules.push({
        assignment_id: item.id,
        teacher_id: item.teacher_id,
        teacher_name: item.teacher.full_name,
        class_id: item.class_id,
        class_name: item.class.class_name,
        subject_id: item.subject_id,
        subject_name: item.subject.subject_name,
        day: slot.day,
        dayIndex: slot.dayIndex,
        blockIndex: slot.blockIndex,
        start_time: slot.block.start,
        end_time: slot.block.end,
        published: false
      });

      return {
        teacherKey,
        classKey,
        subjectDayKey,
        teacherDayKey,
        classId: item.class_id,
        blockIndex: slot.blockIndex
      };
    }

   
function remove(keys) {
  state.teacherBusy.delete(keys.teacherKey);
  state.classBusy.delete(keys.classKey);
  state.classSubjectDay.delete(keys.subjectDayKey);

  decrement(state.teacherDayCount, keys.teacherDayKey);
  decrement(state.classBlockCount, keys.classId);

  const daySlots = state.teacherDaySlots.get(keys.teacherDayKey);

  if (daySlots) {
    daySlots.delete(keys.blockIndex);

    if (!daySlots.size) {
      state.teacherDaySlots.delete(keys.teacherDayKey);
    }
  }

  state.schedules.pop();
}

function placementScore(task, slot) {
  const item = task.assignment;

  // PRIORITAS 1: Memadatkan pembelajaran kelas.
  const classSlots = state.schedules
    .filter(
      (entry) =>
        entry.class_id === item.class_id &&
        entry.dayIndex === slot.dayIndex
    )
    .map((entry) => entry.blockIndex);

  let score = 0;

  if (classSlots.length === 0) {
    // Hindari membuka hari baru jika masih ada
    // kemungkinan menggunakan hari yang sudah aktif.
    score += 45;
  } else {
    const adjacent = classSlots.some(
      (index) =>
        Math.abs(index - slot.blockIndex) === 1
    );

    const nearestDistance = Math.min(
      ...classSlots.map(
        (index) => Math.abs(index - slot.blockIndex)
      )
    );

    if (adjacent) {
      score -= 120;
    } else {
      score += (nearestDistance - 1) * 45;
    }

    // Hari yang sudah memiliki pembelajaran
    // mendapat prioritas lebih tinggi.
    score -= classSlots.length * 35;
  }

  // PRIORITAS 2: Efisiensi jadwal guru.
  const teacherDayKey =
    `${item.teacher_id}|${slot.dayIndex}`;

  const teacherCount =
    state.teacherDayCount.get(teacherDayKey) || 0;

  const teacherSlots =
    state.teacherDaySlots.get(teacherDayKey) || new Set();

  if (teacherCount === 1) {
    const teacherAdjacent =
      teacherSlots.has(slot.blockIndex - 1) ||
      teacherSlots.has(slot.blockIndex + 1);

    score += teacherAdjacent ? -30 : 25;
  }

  score += teacherCount * 12;

  if (teacherSlots.size) {
    const nearestTeacherDistance = Math.min(
      ...Array.from(teacherSlots).map(
        (index) => Math.abs(index - slot.blockIndex)
      )
    );

    score += nearestTeacherDistance * 5;
  }

  // Pemecah nilai seri.
  score += slot.dayIndex * 0.1;
  score += slot.blockIndex * 0.01;

  return score;
}

    function search(remainingTasks) {
      if (!remainingTasks.length) return true;

      state.usedSearch++;

      if (state.usedSearch > SEARCH_LIMIT) {
        throw new Error(
          "Pencarian jadwal mencapai batas komputasi. Periksa kembali konflik dan beban penugasan."
        );
      }

      let selectedIndex = -1;
      let selectedCandidates = null;

      for (let i = 0; i < remainingTasks.length; i++) {
        const task = remainingTasks[i];

        const candidates = slots.filter(
          (slot) => canPlace(task, slot)
        );

        if (!candidates.length) return false;

        if (
          selectedCandidates === null ||
          candidates.length < selectedCandidates.length ||
          (
            candidates.length === selectedCandidates.length &&
            task.expectedBlocks >
              remainingTasks[selectedIndex].expectedBlocks
          )
        ) {
          selectedIndex = i;
          selectedCandidates = candidates;

          if (candidates.length === 1) break;
        }
      }

      const task = remainingTasks[selectedIndex];

      selectedCandidates.sort(
        (a, b) =>
          placementScore(task, a) - placementScore(task, b)
      );

      const nextTasks = remainingTasks.filter(
        (_, index) => index !== selectedIndex
      );

      for (const slot of selectedCandidates) {
        const keys = place(task, slot);

        if (search(nextTasks)) return true;

        remove(keys);
      }

      return false;
    }

    const result = search(tasks);

    if (!result) {
      throw new Error(
        "Jadwal tidak dapat disusun tanpa benturan. Periksa beban guru, kapasitas kelas, jadwal terpublikasi, dan distribusi mata pelajaran."
      );
    }

    return state.schedules.sort((a, b) =>
      a.dayIndex - b.dayIndex ||
      a.blockIndex - b.blockIndex ||
      a.class_name.localeCompare(b.class_name)
    );
  }

  async function generateSimulation() {
       generateButton.disabled = true;
    previewSchedules = [];

    resetExportSelection();
    matrixContainer.innerHTML =
      "<p>Sedang memproses simulasi...</p>";

    summary("Sedang memproses simulasi...");

    try {
      const validationError = validateSelection();

      if (validationError) {
        throw new Error(validationError);
      }

      const academicYear = yearInput.value.trim();
      const semester = semesterInput.value;

      message("Memeriksa jadwal yang sudah dipublikasikan...");

      const { data, error } = await db
        .from("schedules")
        .select(`
          id,
          assignment_id,
          day_name,
          start_time,
          end_time,
          academic_year,
          semester,
          is_published,
          assignment:teaching_assignments(
            id,
            teacher_id,
            class_id,
            subject_id,
            teacher:teachers(full_name),
            class:classes(class_name),
            subject:subjects(subject_name)
          )
        `)
        .eq("academic_year", academicYear)
        .eq("semester", semester)
        .eq("is_published", true);

      if (error) throw error;

      publishedSchedules = data || [];

      message("Menyusun jadwal berdasarkan seluruh ketentuan...");

      previewSchedules = buildSimulation();

      renderSchedule();

      const selected = getSelectedAssignments();

      const totalJP = selected.reduce(
        (total, item) => total + Number(item.hours_per_week),
        0
      );

      const lockedCount = previewSchedules.filter(
        (item) => item.published
      ).length;

      const generatedCount = previewSchedules.length - lockedCount;

      const classSummary = new Map();

      previewSchedules.forEach((item) => {
        classSummary.set(
          item.class_name,
          (classSummary.get(item.class_name) || 0) + 1
        );
      });

      const classSummaryText = Array.from(classSummary.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([name, count]) => {
          const limit = getClassBlockLimit(name);
          return `${name}: ${count}/${limit} blok`;
        })
        .join("; ");

      summary(
        `Simulasi berhasil. Total kebutuhan terpilih: ${totalJP} JP (${totalJP / 2} blok). Jadwal ditampilkan: ${previewSchedules.length} blok, terdiri dari ${lockedCount} jadwal terpublikasi dan ${generatedCount} rancangan baru. Kapasitas kelas: ${classSummaryText}.`
      );

      message(
        "Simulasi berhasil dibuat. Tidak ada perubahan pada database.",
        "success"
      );

    } catch (error) {
      console.error(error);

      previewSchedules = [];
          resetExportSelection();
      matrixContainer.innerHTML =
        "<p>Simulasi tidak berhasil dibuat.</p>";

      summary("Simulasi tidak berhasil dibuat.");
      message(
        error.message || "Terjadi kesalahan saat membuat simulasi.",
        "error"
      );

    } finally {
      generateButton.disabled =
        Boolean(validateSelection()) || !assignmentsChecked;
    }
  }

  function renderSchedule() {
    matrixContainer.innerHTML = "";

    if (!previewSchedules.length) {
      matrixContainer.innerHTML =
        "<p>Belum ada jadwal untuk ditampilkan.</p>";
      return;
    }

    const classOrder = [
      "X PH",
      "X ULP",
      "XI PH",
      "XI ULP",
      "XII PH",
      "XII ULP"
    ];

    const classTitles = {
      "X PH": "JADWAL PEMBELAJARAN KELAS X PERHOTELAN",
      "X ULP": "JADWAL PEMBELAJARAN KELAS X USAHA LAYANAN PARIWISATA",
      "XI PH": "JADWAL PEMBELAJARAN KELAS XI PERHOTELAN",
      "XI ULP": "JADWAL PEMBELAJARAN KELAS XI USAHA LAYANAN PARIWISATA",
      "XII PH": "JADWAL PEMBELAJARAN KELAS XII PERHOTELAN",
      "XII ULP": "JADWAL PEMBELAJARAN KELAS XII USAHA LAYANAN PARIWISATA"
    };

    const classes = [
      ...new Set(previewSchedules.map(item => item.class_name))
    ].sort((a, b) => {
      const indexA = classOrder.indexOf(a);
      const indexB = classOrder.indexOf(b);

      if (indexA === -1 && indexB === -1) {
        return a.localeCompare(b);
      }

      if (indexA === -1) return 1;
      if (indexB === -1) return -1;

      return indexA - indexB;
    });

    const breaks = [
      { label: "ISTIRAHAT I", time: "09.00–09.15" },
      { label: "ISTIRAHAT II", time: "10.45–11.00" }
    ];

    classes.forEach(className => {
      const classSchedules = previewSchedules.filter(
        item => item.class_name === className
      );

      const level = getClassLevel(className);

      const title = classTitles[className] ||
        `JADWAL PEMBELAJARAN KELAS ${className}`;

      let html = `
        <div class="schedule-matrix-card">

          <h3 class="schedule-matrix-title">
            ${escapeHTML(title)}
          </h3>

          <div class="special-event">
            UPACARA BENDERA
            <small>Senin · 06.00–07.30</small>
          </div>

          <div class="matrix-wrapper">
            <table class="schedule-matrix">

              <thead>
                <tr>
                  <th>WAKTU</th>
                  ${DAYS.map(day =>
                    `<th>${escapeHTML(day.toUpperCase())}</th>`
                  ).join("")}
                </tr>
              </thead>

              <tbody>
      `;

      BLOCKS.forEach((block, blockIndex) => {
        html += `
          <tr>
            <td>
              <strong>${escapeHTML(block.label)}</strong>
            </td>
        `;

        DAYS.forEach((day, dayIndex) => {
          const schedule = classSchedules.find(
            item =>
              item.dayIndex === dayIndex &&
              item.blockIndex === blockIndex
          );

          if (
            day === "Jumat" &&
            blockIndex === 2 &&
            (level === "X" || level === "XI")
          ) {
            html += `
              <td class="matrix-pramuka">
                PRAMUKA
              </td>
            `;
            return;
          }

          if (!schedule) {
            html += "<td></td>";
            return;
          }

          const statusLabel = schedule.published
            ? "Terpublikasi"
            : "Rancangan";

          html += `
            <td>
              <span class="matrix-subject">
                ${escapeHTML(schedule.subject_name)}
              </span>

              <span class="matrix-teacher">
                ${escapeHTML(schedule.teacher_name)}
              </span>

              <span class="matrix-teacher">
                ${statusLabel}
              </span>
            </td>
          `;
        });

        html += "</tr>";

        if (blockIndex === 0 || blockIndex === 1) {
          const breakInfo = breaks[blockIndex];

          html += `
            <tr class="matrix-break">
              <td>${breakInfo.time}</td>
              <td colspan="5">${breakInfo.label}</td>
            </tr>
          `;
        }
      });

      html += `
        <tr class="matrix-literacy">
          <td>12.30–13.30</td>
          <td colspan="5">LITERASI</td>
        </tr>
      `;

      html += `
              </tbody>

            </table>
          </div>
        </div>
      `;

        matrixContainer.insertAdjacentHTML("beforeend", html);
    });

    // Tampilkan pilihan kelas setelah matriks selesai dibuat.
    renderExportClassSelection();
  }

   loadButton.addEventListener("click", loadAssignments);
  generateButton.addEventListener("click", generateSimulation);
  selectAllButton.addEventListener("click", selectAllAssignments);

  selectAllExportButton.addEventListener(
    "click",
    selectAllExportClasses
  );

  clearExportButton.addEventListener(
    "click",
    clearExportClasses
  );

  if (!db) {
    message("Supabase belum terhubung.", "error");
    loadButton.disabled = true;
    generateButton.disabled = true;
  } else {
    generateButton.disabled = true;
    message("Silakan muat data penugasan terlebih dahulu.");
  }
})();
