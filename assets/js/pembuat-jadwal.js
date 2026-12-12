
(function () {
  "use strict";

  const db = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  const yearInput = $("academicYear");
  const semesterInput = $("semester");
  const loadButton = $("loadAssignmentsButton");
  const generateButton = $("generateButton");
  const assignmentBody = $("assignmentTableBody");
  const scheduleBody = $("scheduleTableBody");
  const statusBox = $("statusMessage");
  const summaryBox = $("scheduleSummary");

  const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat"];

  const BLOCKS = [
    { start: "07:30", end: "09:00", label: "07.30–09.00" },
    { start: "09:15", end: "10:45", label: "09.15–10.45" },
    { start: "11:00", end: "12:30", label: "11.00–12.30" }
  ];

  const SEARCH_LIMIT = 200000;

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
        !item.teacher?.full_name ||
        !item.class?.class_name ||
        !item.subject?.subject_name
      ) {
        return "Ada penugasan dengan data relasi tidak lengkap.";
      }

      if (
        !Number.isInteger(Number(item.hours_per_week)) ||
        Number(item.hours_per_week) <= 0
      ) {
        return "Jumlah pertemuan salah satu penugasan tidak valid.";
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

    const meetings = selected.reduce(
      (total, item) => total + Number(item.hours_per_week || 0),
      0
    );

    generateButton.disabled =
      Boolean(error) || !assignmentsChecked;

    if (error) {
      message(error, "error");
    } else {
      message(
        `Total penugasan: ${assignments.length}. Dipilih: ${selected.length}. Kebutuhan: ${meetings} pertemuan/minggu. Pemeriksaan pemilihan selesai.`,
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
        <td>${Number(item.hours_per_week || 0)}</td>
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
          scheduleBody.innerHTML = "";
          summary("Simulasi perlu dibuat ulang setelah perubahan pilihan.");

          updateSelectionStatus();
        });
      });
  }

  async function loadAssignments() {
    if (!db) {
      message("Koneksi Supabase tidak ditemukan.", "error");
      return;
    }

    const academicYear = yearInput.value.trim();
    const semester = semesterInput.value;

    if (!academicYear || !semester) {
      message("Tahun pelajaran dan semester wajib diisi.", "error");
      return;
    }

    loadButton.disabled = true;
    generateButton.disabled = true;

    assignments = [];
    publishedSchedules = [];
    previewSchedules = [];
    assignmentsChecked = false;

    assignmentBody.innerHTML = "";
    scheduleBody.innerHTML = "";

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
        message("Tidak ditemukan penugasan pada tahun pelajaran dan semester tersebut.", "error");
      }

      summary(`Ditemukan ${assignments.length} data penugasan.`);

    } catch (error) {
      console.error(error);
      message("Gagal memuat penugasan: " + error.message, "error");
      summary("Pemuatan data gagal.");
    } finally {
      loadButton.disabled = false;
    }
  }

  function timeToMinutes(value) {
    const parts = String(value).split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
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
      assignmentCount: new Map(),
      schedules: [],
      usedSearch: 0
    };

    const publishedByAssignment = new Map();

    function addLockedSchedule(schedule) {
      const assignment = schedule.assignment;

      if (!assignment) return;

      const teacherId = assignment.teacher_id;
      const classId = assignment.class_id;

      const dayIndex = DAYS.indexOf(schedule.day_name);

      const blockIndex = BLOCKS.findIndex(
        (block) =>
          block.start === String(schedule.start_time).slice(0, 5) &&
          block.end === String(schedule.end_time).slice(0, 5)
      );

      if (dayIndex < 0 || blockIndex < 0) {
        throw new Error(
          `Jadwal terpublikasi di luar blok waktu yang ditentukan: ${schedule.day_name}.`
        );
      }

      const slot = getSlot(dayIndex, blockIndex);

      const teacherKey = `${teacherId}|${slot}`;
      const classKey = `${classId}|${slot}`;
      const subjectDayKey = `${classId}|${assignment.subject_id}|${dayIndex}`;
      const teacherDayKey = `${teacherId}|${dayIndex}`;
      const classKeyDay = `${classId}|${dayIndex}`;

      if (
        state.teacherBusy.has(teacherKey) ||
        state.classBusy.has(classKey) ||
        state.classSubjectDay.has(subjectDayKey)
      ) {
        throw new Error("Ada benturan pada jadwal yang sudah dipublikasikan. Periksa data jadwal terlebih dahulu.");
      }

      state.teacherBusy.add(teacherKey);
      state.classBusy.add(classKey);
      state.classSubjectDay.add(subjectDayKey);

      state.teacherDayCount.set(
        teacherDayKey,
        (state.teacherDayCount.get(teacherDayKey) || 0) + 1
      );

      state.classBlockCount.set(
        classId,
        (state.classBlockCount.get(classId) || 0) + 1
      );

      state.schedules.push({
        assignment_id: schedule.assignment_id,
        teacher_id: teacherId,
        teacher_name: assignment.teacher?.full_name || "-",
        class_id: classId,
        class_name: assignment.class?.class_name || "-",
        subject_id: assignment.subject_id,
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
      if (count > 15) {
        throw new Error(`Kelas ${classId} sudah memiliki lebih dari 15 blok terpublikasi per minggu.`);
      }
    }

    const tasks = [];

    selected.forEach((item) => {
      const existing = publishedByAssignment.get(item.id) || [];

      const remaining = Number(item.hours_per_week) - existing.length;

      if (remaining < 0) {
        throw new Error(
          `Jumlah jadwal terpublikasi untuk ${item.subject.subject_name} melebihi kebutuhan penugasan.`
        );
      }

      for (let i = 0; i < remaining; i++) {
        tasks.push({
          assignment: item,
          meeting: i + 1
        });
      }
    });

    const classWeeklyDemand = new Map();

    selected.forEach((item) => {
      const classId = item.class_id;

      classWeeklyDemand.set(
        classId,
        (classWeeklyDemand.get(classId) || 0) +
        Number(item.hours_per_week)
      );
    });

    for (const [classId, demand] of classWeeklyDemand.entries()) {
      const alreadyPublished = state.classBlockCount.get(classId) || 0;

      if (alreadyPublished + demand > 15) {
        throw new Error(
          `Kebutuhan kelas melebihi kapasitas 15 blok per minggu. Kelas: ${classId}.`
        );
      }
    }

    tasks.sort((a, b) => {
      const demandA = Number(a.assignment.hours_per_week);
      const demandB = Number(b.assignment.hours_per_week);

      if (demandA !== demandB) return demandB - demandA;

      return String(a.assignment.id).localeCompare(
        String(b.assignment.id)
      );
    });

    function canPlace(task, slot) {
      const item = task.assignment;

      const teacherId = item.teacher_id;
      const classId = item.class_id;
      const subjectId = item.subject_id;

      const teacherKey = `${teacherId}|${slot.key}`;
      const classKey = `${classId}|${slot.key}`;
      const subjectDayKey = `${classId}|${subjectId}|${slot.dayIndex}`;
      const teacherDayKey = `${teacherId}|${slot.dayIndex}`;

      if (state.teacherBusy.has(teacherKey)) return false;
      if (state.classBusy.has(classKey)) return false;
      if (state.classSubjectDay.has(subjectDayKey)) return false;

      if ((state.teacherDayCount.get(teacherDayKey) || 0) >= 3) {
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

      state.teacherDayCount.set(
        teacherDayKey,
        (state.teacherDayCount.get(teacherDayKey) || 0) + 1
      );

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

      state.assignmentCount.set(
        item.id,
        (state.assignmentCount.get(item.id) || 0) + 1
      );

      return {
        teacherKey,
        classKey,
        subjectDayKey,
        teacherDayKey
      };
    }

    function remove(task, slot, keys) {
      state.teacherBusy.delete(keys.teacherKey);
      state.classBusy.delete(keys.classKey);
      state.classSubjectDay.delete(keys.subjectDayKey);

      const count = state.teacherDayCount.get(keys.teacherDayKey) || 0;

      if (count <= 1) {
        state.teacherDayCount.delete(keys.teacherDayKey);
      } else {
        state.teacherDayCount.set(keys.teacherDayKey, count - 1);
      }

      state.assignmentCount.set(
        task.assignment.id,
        (state.assignmentCount.get(task.assignment.id) || 1) - 1
      );

      state.schedules.pop();
    }

    function search(index) {
      if (index >= tasks.length) return true;

      state.usedSearch++;

      if (state.usedSearch > SEARCH_LIMIT) {
        throw new Error("Pencarian jadwal mencapai batas komputasi. Kurangi penugasan atau periksa konflik guru.");
      }

      const task = tasks[index];

      const candidates = slots
        .filter((slot) => canPlace(task, slot))
        .sort((a, b) => {
          const countA =
            state.classBlockCount.get(task.assignment.class_id) || 0;

          const countB =
            state.classBlockCount.get(task.assignment.class_id) || 0;

          return (
            countA * 100 + a.dayIndex * 10 + a.blockIndex -
            (countB * 100 + b.dayIndex * 10 + b.blockIndex)
          );
        });

      for (const slot of candidates) {
        const keys = place(task, slot);

        if (search(index + 1)) return true;

        remove(task, slot, keys);
      }

      return false;
    }

    const result = search(0);

    if (!result) {
      throw new Error(
        "Jadwal belum dapat disusun tanpa benturan. Periksa beban guru, jumlah pertemuan, dan ketersediaan blok."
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

      message("Menyusun simulasi jadwal...");

      previewSchedules = buildSimulation();

      renderSchedule();

      const selected = getSelectedAssignments();

      const totalMeetings = selected.reduce(
        (total, item) => total + Number(item.hours_per_week),
        0
      );

      const lockedCount = previewSchedules.filter(
        (item) => item.published
      ).length;

      summary(
        `Simulasi selesai. ${previewSchedules.length} jadwal ditampilkan, termasuk ${lockedCount} jadwal terpublikasi yang dipertahankan. Kebutuhan penugasan terpilih: ${totalMeetings} pertemuan/minggu.`
      );

      message(
        "Simulasi berhasil dibuat. Belum ada perubahan pada database.",
        "success"
      );

    } catch (error) {
      console.error(error);
      previewSchedules = [];
      scheduleBody.innerHTML = "";
      summary("Simulasi tidak berhasil dibuat.");
      message(error.message, "error");
    } finally {
      generateButton.disabled = Boolean(validateSelection()) || !assignmentsChecked;
    }
  }

  function renderSchedule() {
    scheduleBody.innerHTML = "";

    if (!previewSchedules.length) {
      scheduleBody.innerHTML =
        '<tr><td colspan="7">Belum ada jadwal untuk ditampilkan.</td></tr>';
      return;
    }

    previewSchedules.forEach((item, index) => {
      const row = document.createElement("tr");

      row.innerHTML = `
        <td>${index + 1}</td>
        <td>${escapeHTML(item.day)}</td>
        <td>${escapeHTML(BLOCKS[item.blockIndex].label)}</td>
        <td>${escapeHTML(item.class_name)}</td>
        <td>${escapeHTML(item.subject_name)}</td>
        <td>${escapeHTML(item.teacher_name)}</td>
        <td>${item.published ? "Terpublikasi" : "Rancangan"}</td>
      `;

      scheduleBody.appendChild(row);
    });
  }

  loadButton.addEventListener("click", loadAssignments);
  generateButton.addEventListener("click", generateSimulation);

  if (!db) {
    message("Supabase belum terhubung.", "error");
    loadButton.disabled = true;
    generateButton.disabled = true;
  } else {
    generateButton.disabled = true;
    message("Silakan muat data penugasan terlebih dahulu.");
  }
})();
