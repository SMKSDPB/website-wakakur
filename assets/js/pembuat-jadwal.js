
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
        !Number.isInteger(item.hours_per_week) ||
        item.hours_per_week <= 0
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
        return "Ada dua ID kelas dengan nama yang sama setelah normalisasi. Periksa data kelas terlebih dahulu.";
      }
    }

    return null;
  }

  function renderAssignments() {
    if (!assignments.length) {
      assignmentBody.innerHTML = `
        <tr><td colspan="6">Belum ada data penugasan.</td></tr>
      `;
      return;
    }

    const groups = duplicateGroups(assignments);

    assignmentBody.innerHTML = assignments.map((item, index) => {
      const key = `${item.class_id}|${item.subject_id}`;
      const duplicate = groups.get(key).length > 1;

      let state = "Siap digunakan";

      if (duplicate) state = "Periksa penugasan ganda";

      if (
        !item.teacher?.full_name ||
        !item.class?.class_name ||
        !item.subject?.subject_name ||
        !Number.isInteger(item.hours_per_week) ||
        item.hours_per_week <= 0
      ) {
        state = "Data tidak valid";
      }

      const disabled = state === "Data tidak valid";

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHTML(item.teacher?.full_name || "-")}</td>
          <td>${escapeHTML(item.class?.class_name || "-")}</td>
          <td>${escapeHTML(item.subject?.subject_name || "-")}</td>
          <td>${escapeHTML(item.hours_per_week)}</td>
          <td>
            <div>${escapeHTML(state)}</div>
            <label style="display:block;margin-top:6px;">
              <input
                type="checkbox"
                data-assignment-id="${escapeHTML(item.id)}"
                ${item.includeInSchedule ? "checked" : ""}
                ${disabled ? "disabled" : ""}
              >
              Gunakan penugasan
            </label>
          </td>
        </tr>
      `;
    }).join("");

    updateSelectionStatus();
  }

  function updateSelectionStatus() {
    const selected = getSelectedAssignments();

    const meetings = selected.reduce(
      (total, item) => total + Number(item.hours_per_week || 0),
      0
    );

    const error = validateSelection();

    message(
      `Total penugasan: ${assignments.length}. ` +
      `Dipilih: ${selected.length}. ` +
      `Kebutuhan: ${meetings} pertemuan/minggu.` +
      (error ? ` ${error}` : " Pemeriksaan pemilihan selesai."),
      error ? "error" : "success"
    );

    generateButton.disabled = Boolean(error) || !assignmentsChecked;
  }

  async function loadAssignments() {
    if (!db) {
      message("Koneksi Supabase tidak ditemukan.", "error");
      return;
    }

    const year = yearInput.value.trim();
    const semester = semesterInput.value;

    if (!year || !semester) {
      message("Tahun pelajaran dan semester wajib diisi.", "error");
      return;
    }

    loadButton.disabled = true;
    generateButton.disabled = true;
    assignmentsChecked = false;

    previewSchedules = [];
    scheduleBody.innerHTML =
      `<tr><td colspan="5">Belum ada hasil penjadwalan.</td></tr>`;

    summary("Jadwal belum dibuat.");
    message("Sedang membaca data penugasan...");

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
        .eq("academic_year", year)
        .eq("semester", semester);

      if (error) throw error;

      assignments = (data || []).map((item) => ({
        ...item,
        includeInSchedule: false
      }));

      const groups = duplicateGroups(assignments);

      groups.forEach((group) => {
        if (group.length === 1) {
          const item = group[0];

          item.includeInSchedule = Boolean(
            item.teacher?.full_name &&
            item.class?.class_name &&
            item.subject?.subject_name &&
            Number.isInteger(item.hours_per_week) &&
            item.hours_per_week > 0
          );
        }
      });

      assignmentsChecked = true;
      renderAssignments();

      const duplicateCount = [...groups.values()]
        .filter((group) => group.length > 1).length;

      if (duplicateCount) {
        message(
          `Data berhasil dibaca. Ditemukan ${duplicateCount} kelompok penugasan ganda. Tentukan pilihan Wakakur.`,
          "error"
        );
      } else {
        message(
          `Data berhasil dibaca: ${assignments.length} penugasan.`,
          "success"
        );
      }

    } catch (error) {
      console.error(error);
      assignments = [];
      assignmentsChecked = false;

      assignmentBody.innerHTML =
        `<tr><td colspan="6">Gagal membaca data penugasan.</td></tr>`;

      message(error.message || "Gagal membaca data Supabase.", "error");

    } finally {
      loadButton.disabled = false;
      updateSelectionStatus();
    }
  }

  function timeToMinutes(value) {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  }

  function overlaps(startA, endA, startB, endB) {
    return startA < endB && startB < endA;
  }

  function slotKey(dayIndex, blockIndex) {
    return `${dayIndex}|${blockIndex}`;
  }

  function teacherDayKey(teacherId, dayIndex) {
    return `${teacherId}|${dayIndex}`;
  }

  function subjectDayKey(classId, subjectId, dayIndex) {
    return `${classId}|${subjectId}|${dayIndex}`;
  }

  async function loadPublishedSchedules(year, semester) {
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
        assignment:teaching_assignments (
          id,
          teacher_id,
          class_id,
          subject_id,
          teacher:teachers(full_name),
          class:classes(class_name),
          subject:subjects(subject_name)
        )
      `)
      .eq("academic_year", year)
      .eq("semester", semester)
      .eq("is_published", true);

    if (error) throw error;

    return data || [];
  }

  function buildSimulation(selected, fixedSchedules) {
    const state = {
      teacherBusy: new Set(),
      classBusy: new Set(),
      subjectDays: new Set(),
      teacherDayCount: new Map(),
      classBlockCount: new Map(),
      existingCount: new Map(),
      result: [],
      nodes: 0
    };

    const dayIndex = new Map(
      DAYS.map((day, index) => [day.toLowerCase(), index])
    );

    const classDayCount = new Map();

    // Jadwal terpublikasi menjadi jadwal terkunci.
    for (const schedule of fixedSchedules) {
      const assignment = schedule.assignment;

      if (
        !assignment ||
        !assignment.teacher_id ||
        !assignment.class_id ||
        !assignment.subject_id
      ) {
        throw new Error(
          "Ada jadwal terpublikasi dengan relasi penugasan tidak lengkap."
        );
      }

      const day = dayIndex.get(
        String(schedule.day_name).toLowerCase()
      );

      if (day === undefined) {
        throw new Error(
          `Hari pada jadwal terkunci tidak dikenal: ${schedule.day_name}`
        );
      }

      const start = timeToMinutes(schedule.start_time);
      const end = timeToMinutes(schedule.end_time);

      const matchingBlocks = BLOCKS
        .map((block, index) => ({
          index,
          start: timeToMinutes(block.start),
          end: timeToMinutes(block.end)
        }))
        .filter((block) =>
          overlaps(start, end, block.start, block.end)
        );

      if (
        matchingBlocks.length !== 1 ||
        start !== matchingBlocks[0].start ||
        end !== matchingBlocks[0].end
      ) {
        throw new Error(
          `Jadwal terpublikasi ${assignment.class?.class_name || ""} pada ${schedule.day_name} ${schedule.start_time}–${schedule.end_time} tidak sesuai dengan blok resmi. Periksa jadwal tersebut sebelum membuat simulasi.`
        );
      }

      const block = matchingBlocks[0].index;
      const key = slotKey(day, block);

      const teacherKey = teacherDayKey(assignment.teacher_id, day);
      const subjectKey = subjectDayKey(
        assignment.class_id,
        assignment.subject_id,
        day
      );

      if (
        state.teacherBusy.has(
          `${assignment.teacher_id}|${key}`
        ) ||
        state.classBusy.has(
          `${assignment.class_id}|${key}`
        )
      ) {
        throw new Error(
          "Ditemukan benturan pada jadwal yang sudah dipublikasikan. Simulasi dihentikan."
        );
      }

      if (state.subjectDays.has(subjectKey)) {
        throw new Error(
          "Ditemukan mata pelajaran yang terjadwal lebih dari sekali pada hari yang sama untuk satu kelas."
        );
      }

      state.teacherBusy.add(`${assignment.teacher_id}|${key}`);
      state.classBusy.add(`${assignment.class_id}|${key}`);
      state.subjectDays.add(subjectKey);

      state.teacherDayCount.set(
        teacherKey,
        (state.teacherDayCount.get(teacherKey) || 0) + 1
      );

      const classBlockKey =
        `${assignment.class_id}|${block}`;

      state.classBlockCount.set(
        classBlockKey,
        (state.classBlockCount.get(classBlockKey) || 0) + 1
      );

      const cdKey = `${assignment.class_id}|${day}`;

      classDayCount.set(
        cdKey,
        (classDayCount.get(cdKey) || 0) + 1
      );

      state.existingCount.set(
        assignment.id,
        (state.existingCount.get(assignment.id) || 0) + 1
      );
    }

    // Hitung kebutuhan pertemuan yang belum terpenuhi.
    const tasks = [];

    for (const item of selected) {
      const alreadyPublished =
        state.existingCount.get(item.id) || 0;

      const remaining =
        item.hours_per_week - alreadyPublished;

      if (remaining < 0) {
        throw new Error(
          `Jumlah jadwal terpublikasi melebihi kebutuhan untuk ${item.subject.subject_name} di ${item.class.class_name}.`
        );
      }

      for (let i = 0; i < remaining; i++) {
        tasks.push(item);
      }
    }

    // Periksa kapasitas maksimal setiap kelas.
    const classTotals = new Map();

    selected.forEach((item) => {
      classTotals.set(
        item.class_id,
        (classTotals.get(item.class_id) || 0) +
        item.hours_per_week
      );
    });

    for (const [classId, total] of classTotals) {
      if (total > 15) {
        const item = selected.find(
          (entry) => entry.class_id === classId
        );

        throw new Error(
          `Kelas ${item.class.class_name} membutuhkan ${total} pertemuan, sedangkan kapasitas hanya 15 blok per minggu.`
        );
      }
    }

    // Jadwal yang akan dicari menggunakan backtracking.
    const remainingByAssignment = new Map();

    tasks.forEach((item) => {
      remainingByAssignment.set(
        item.id,
        (remainingByAssignment.get(item.id) || 0) + 1
      );
    });

    const lastSlot = new Map();

    function getCandidates(item) {
      const candidates = [];

      for (let day = 0; day < 5; day++) {
        for (let block = 0; block < 3; block++) {
          const slot = day * 3 + block;
          const key = slotKey(day, block);

          if (
            slot <= (lastSlot.get(item.id) ?? -1)
          ) continue;

          if (
            state.classBusy.has(`${item.class_id}|${key}`)
          ) continue;

          if (
            state.teacherBusy.has(`${item.teacher_id}|${key}`)
          ) continue;

          if (
            state.subjectDays.has(
              subjectDayKey(item.class_id, item.subject_id, day)
            )
          ) continue;

          const teacherCount =
            state.teacherDayCount.get(
              teacherDayKey(item.teacher_id, day)
            ) || 0;

          if (teacherCount >= 3) continue;

          candidates.push({ day, block, slot });
        }
      }

      // Sebarkan posisi blok agar tidak monoton.
      candidates.sort((a, b) => {
        const countA =
          state.classBlockCount.get(
            `${item.class_id}|${a.block}`
          ) || 0;

        const countB =
          state.classBlockCount.get(
            `${item.class_id}|${b.block}`
          ) || 0;

        const dayA =
          classDayCount.get(`${item.class_id}|${a.day}`) || 0;

        const dayB =
          classDayCount.get(`${item.class_id}|${b.day}`) || 0;

        return (
          countA * 100 + dayA * 10 + a.slot -
          (countB * 100 + dayB * 10 + b.slot)
        );
      });

      return candidates;
    }

    function search() {
      state.nodes++;

      if (state.nodes > SEARCH_LIMIT) return false;

      const remainingItems = [...remainingByAssignment.entries()]
        .filter(([, count]) => count > 0)
        .map(([id]) => selected.find((item) => item.id === id));

      if (!remainingItems.length) return true;

      // Pilih penugasan dengan pilihan slot paling sedikit.
      let chosen = null;
      let chosenCandidates = null;

      for (const item of remainingItems) {
        const candidates = getCandidates(item);

        if (
          !chosenCandidates ||
          candidates.length < chosenCandidates.length
        ) {
          chosen = item;
          chosenCandidates = candidates;
        }

        if (!candidates.length) return false;
      }

      for (const candidate of chosenCandidates) {
        const { day, block, slot } = candidate;
        const key = slotKey(day, block);

        const teacherKey = teacherDayKey(
          chosen.teacher_id,
          day
        );

        const subjectKey = subjectDayKey(
          chosen.class_id,
          chosen.subject_id,
          day
        );

        const classBlockKey =
          `${chosen.class_id}|${block}`;

        const cdKey = `${chosen.class_id}|${day}`;

        state.teacherBusy.add(`${chosen.teacher_id}|${key}`);
        state.classBusy.add(`${chosen.class_id}|${key}`);
        state.subjectDays.add(subjectKey);

        state.teacherDayCount.set(
          teacherKey,
          (state.teacherDayCount.get(teacherKey) || 0) + 1
        );

        state.classBlockCount.set(
          classBlockKey,
          (state.classBlockCount.get(classBlockKey) || 0) + 1
        );

        classDayCount.set(
          cdKey,
          (classDayCount.get(cdKey) || 0) + 1
        );

        const previousLast = lastSlot.get(chosen.id);
        lastSlot.set(chosen.id, slot);

        remainingByAssignment.set(
          chosen.id,
          remainingByAssignment.get(chosen.id) - 1
        );

        state.result.push({
          assignment_id: chosen.id,
          teacher_id: chosen.teacher_id,
          class_id: chosen.class_id,
          subject_id: chosen.subject_id,
          day_name: DAYS[day],
          start_time: BLOCKS[block].start,
          end_time: BLOCKS[block].end,
          teacher_name: chosen.teacher.full_name,
          class_name: chosen.class.class_name,
          subject_name: chosen.subject.subject_name,
          block_index: block
        });

        if (search()) return true;

        state.result.pop();

        remainingByAssignment.set(
          chosen.id,
          remainingByAssignment.get(chosen.id) + 1
        );

        if (previousLast === undefined) {
          lastSlot.delete(chosen.id);
        } else {
          lastSlot.set(chosen.id, previousLast);
        }

        state.teacherBusy.delete(`${chosen.teacher_id}|${key}`);
        state.classBusy.delete(`${chosen.class_id}|${key}`);
        state.subjectDays.delete(subjectKey);

        const teacherCount =
          state.teacherDayCount.get(teacherKey) - 1;

        if (teacherCount) {
          state.teacherDayCount.set(teacherKey, teacherCount);
        } else {
          state.teacherDayCount.delete(teacherKey);
        }

        const blockCount =
          state.classBlockCount.get(classBlockKey) - 1;

        if (blockCount) {
          state.classBlockCount.set(classBlockKey, blockCount);
        } else {
          state.classBlockCount.delete(classBlockKey);
        }

        const dayCount = classDayCount.get(cdKey) - 1;

        if (dayCount) {
          classDayCount.set(cdKey, dayCount);
        } else {
          classDayCount.delete(cdKey);
        }
      }

      return false;
    }

    const success = search();

    if (!success) {
      throw new Error(
        state.nodes > SEARCH_LIMIT
          ? "Pencarian mencapai batas komputasi. Jadwal belum dapat ditemukan secara pasti."
          : "Tidak ditemukan susunan jadwal yang memenuhi seluruh ketentuan."
      );
    }

    return {
      generated: state.result,
      locked: fixedSchedules,
      searchNodes: state.nodes
    };
  }

  function renderPreview(result) {
    const rows = [
      ...result.locked.map((item) => ({
        day_name: item.day_name,
        start_time: item.start_time,
        end_time: item.end_time,
        class_name: item.assignment.class.class_name,
        subject_name: item.assignment.subject.subject_name,
        teacher_name: item.assignment.teacher.full_name,
        locked: true
      })),
      ...result.generated.map((item) => ({
        ...item,
        locked: false
      }))
    ];

    const dayOrder = new Map(
      DAYS.map((day, index) => [day, index])
    );

    rows.sort((a, b) =>
      dayOrder.get(a.day_name) - dayOrder.get(b.day_name) ||
      a.start_time.localeCompare(b.start_time) ||
      a.class_name.localeCompare(b.class_name)
    );

    if (!rows.length) {
      scheduleBody.innerHTML =
        `<tr><td colspan="5">Tidak ada jadwal untuk ditampilkan.</td></tr>`;
      return;
    }

    scheduleBody.innerHTML = rows.map((item) => `
      <tr>
        <td>${escapeHTML(item.day_name)}${item.locked ? " (Terkunci)" : ""}</td>
        <td>${escapeHTML(item.start_time)}–${escapeHTML(item.end_time)}</td>
        <td>${escapeHTML(item.class_name)}</td>
        <td>${escapeHTML(item.subject_name)}</td>
        <td>${escapeHTML(item.teacher_name)}</td>
      </tr>
    `).join("");

    summary(
      `Simulasi berhasil.\n` +
      `Jadwal baru: ${result.generated.length} pertemuan.\n` +
      `Jadwal terpublikasi terkunci: ${result.locked.length} pertemuan.\n` +
      `Total pencarian: ${result.searchNodes} langkah.\n` +
      `Status: SIMULASI SAJA — belum disimpan ke Supabase.`
    );
  }

  async function generatePreview() {
    const error = validateSelection();

    if (error) {
      message(error, "error");
      return;
    }

    const year = yearInput.value.trim();
    const semester = semesterInput.value;

    generateButton.disabled = true;
    loadButton.disabled = true;

    previewSchedules = [];
    scheduleBody.innerHTML =
      `<tr><td colspan="5">Sedang menyusun simulasi...</td></tr>`;

    summary("Sedang memproses jadwal...");
    message("Memeriksa jadwal yang sudah dipublikasikan...");

    try {
      publishedSchedules = await loadPublishedSchedules(
        year,
        semester
      );

      const selected = getSelectedAssignments();

      const result = buildSimulation(
        selected,
        publishedSchedules
      );

      previewSchedules = result.generated;
      renderPreview(result);

      message(
        "Simulasi berhasil dibuat. Periksa hasil jadwal sebelum tahap penyimpanan.",
        "success"
      );

    } catch (error) {
      console.error("Simulasi jadwal gagal:", error);

      previewSchedules = [];

      scheduleBody.innerHTML =
        `<tr><td colspan="5">Simulasi gagal. Periksa pesan status.</td></tr>`;

      summary("Jadwal belum berhasil disusun.");

      message(
        error.message || "Terjadi kesalahan saat menyusun jadwal.",
        "error"
      );

    } finally {
      generateButton.disabled = !assignmentsChecked ||
        Boolean(validateSelection());

      loadButton.disabled = false;
    }
  }

  if (loadButton) {
    loadButton.addEventListener("click", loadAssignments);
  }

  if (generateButton) {
    generateButton.addEventListener("click", generatePreview);
    generateButton.disabled = true;
  }

  if (assignmentBody) {
    assignmentBody.addEventListener("change", (event) => {
      const checkbox = event.target;

      if (
        !checkbox.matches(
          'input[type="checkbox"][data-assignment-id]'
        )
      ) return;

      const item = assignments.find(
        (entry) => entry.id === checkbox.dataset.assignmentId
      );

      if (!item) return;

      item.includeInSchedule = checkbox.checked;

      // Perubahan pilihan membatalkan hasil simulasi sebelumnya.
      previewSchedules = [];

      scheduleBody.innerHTML =
        `<tr><td colspan="5">Pilihan berubah. Buat simulasi ulang.</td></tr>`;

      summary("Jadwal belum dibuat.");

      updateSelectionStatus();
    });
  }

})();
