
(function () {
  "use strict";

  const client = window.supabaseClient;
  const $ = (id) => document.getElementById(id);

  const academicYearInput = $("academicYear");
  const ganjilContainer = $("semesterGanjil");
  const genapContainer = $("semesterGenap");
  const recapGanjil = $("recapGanjil");
const recapGenap = $("recapGenap");

  // Elemen modal
  const addEventButton = $("addEventButton");
  const eventModal = $("eventModal");
  const eventForm = $("eventForm");
  const eventModalTitle = $("eventModalTitle");
  const cancelEventButton = $("cancelEventButton");
  const saveEventButton = $("saveEventButton");

  // Elemen formulir
  const eventIdInput = $("eventId");
  const eventTitleInput = $("eventTitle");
  const eventCategoryInput = $("eventCategory");
  const eventStartDateInput = $("eventStartDate");
  const eventEndDateInput = $("eventEndDate");
  const eventResponsibleInput = $("eventResponsible");
  const eventImplementerInput = $("eventImplementer");
  const eventDescriptionInput = $("eventDescription");
  const printCalendarButton = $("printCalendarButton");
  const printSemesterSelect = $("printSemesterSelect");
  const includeLetterhead = $("includeLetterhead");
  // NAVIGASI SLIDE SEMESTER
const ganjilSlide = $("semesterSlideGanjil");
const genapSlide = $("semesterSlideGenap");
const previousSemesterButton = $("previousSemesterButton");
const nextSemesterButton = $("nextSemesterButton");
const semesterIndicator = $("semesterIndicator");

let currentSemesterSlide = 0;
  // NAVIGASI ANTAR SEMESTER
function updateSemesterSlide() {
  const isGanjil = currentSemesterSlide === 0;

  ganjilSlide.classList.toggle("active", isGanjil);
  genapSlide.classList.toggle("active", !isGanjil);

  previousSemesterButton.disabled = isGanjil;
  nextSemesterButton.disabled = !isGanjil;

  semesterIndicator.textContent = isGanjil
    ? "SEMESTER GANJIL — 1 / 2"
    : "SEMESTER GENAP — 2 / 2";
}

previousSemesterButton.addEventListener("click", function () {
  currentSemesterSlide = 0;
  updateSemesterSlide();
});

nextSemesterButton.addEventListener("click", function () {
  currentSemesterSlide = 1;
  updateSemesterSlide();
});

  const categoryColors = {
  "Kegiatan Akademik": "#16a34a",
  "Ujian dan Penilaian": "#eab308",
  "Supervisi": "#16a34a",
  "Rapat dan Koordinasi": "#16a34a",
  "Libur dan Hari Besar": "#dc2626",
  "Kegiatan Sekolah": "#16a34a",
  "Lainnya": "#6b7280"
};

  const monthNames = [
    "JANUARI", "FEBRUARI", "MARET", "APRIL",
    "MEI", "JUNI", "JULI", "AGUSTUS",
    "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"
  ];

  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

  let events = [];

  // VALIDASI TAHUN AJARAN

  function getAcademicYearParts() {
    const parts = academicYearInput.value.trim().split("/");
    const startYear = Number(parts[0]);
    const endYear = Number(parts[1]);

    if (
      parts.length !== 2 ||
      !Number.isInteger(startYear) ||
      !Number.isInteger(endYear) ||
      endYear !== startYear + 1
    ) {
      throw new Error("Format tahun ajaran tidak valid.");
    }

    return { startYear, endYear };
  }

  function getSemester(dateString) {
    const month = Number(dateString.substring(5, 7));
    return month >= 7 && month <= 12 ? "Ganjil" : "Genap";
  }

  function isDateWithinAcademicYear(dateString) {
    const { startYear, endYear } = getAcademicYearParts();

    return (
      dateString >= `${startYear}-07-01` &&
      dateString <= `${endYear}-06-30`
    );
  }

  // MEMUAT DATA KEGIATAN

  async function loadEvents() {
    const academicYear = academicYearInput.value.trim();

    const { data, error } = await client
      .from("academic_events")
      .select(`
        id,
        title,
        description,
        start_date,
        end_date,
        category,
        responsible_person,
        implementing_person,
        academic_year,
        semester,
        is_published
      `)
      .eq("academic_year", academicYear)
      .order("start_date", { ascending: true });

    if (error) {
      console.error("Gagal memuat kalender:", error.message);
      alert("Gagal mengambil data kalender: " + error.message);
      return;
    }

    events = data || [];
    renderCalendar();
  }

  // MODAL TAMBAH KEGIATAN

  function openEventModal() {
    eventForm.reset();
    eventIdInput.value = "";

    eventModalTitle.textContent = "Tambah Kegiatan";
    saveEventButton.textContent = "Simpan Kegiatan";

    eventModal.classList.add("active");
    eventTitleInput.focus();
  }

  function closeEventModal() {
    eventModal.classList.remove("active");
    eventForm.reset();
    eventIdInput.value = "";
  }

  addEventButton.addEventListener("click", openEventModal);
  cancelEventButton.addEventListener("click", closeEventModal);
  // CETAK BERDASARKAN PILIHAN SEMESTER
printCalendarButton.addEventListener("click", function () {
  const selectedSemester = printSemesterSelect.value;

  document.body.classList.remove(
    "print-ganjil",
    "print-genap",
    "print-both",
    "print-with-letterhead"
  );

  document.body.classList.add("print-" + selectedSemester);

  // Tampilkan kop surat jika checkbox dicentang
  if (includeLetterhead.checked) {
    document.body.classList.add("print-with-letterhead");
  }

  window.print();
});

// KEMBALIKAN TAMPILAN SETELAH CETAK
window.addEventListener("afterprint", function () {
  document.body.classList.remove(
    "print-ganjil",
    "print-genap",
    "print-both",
    "print-with-letterhead"
  );
});
  // MENYIMPAN KEGIATAN BARU

  eventForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const title = eventTitleInput.value.trim();
    const category = eventCategoryInput.value;
    const startDate = eventStartDateInput.value;
    const endDate = eventEndDateInput.value || null;
    const responsible = eventResponsibleInput.value.trim();
    const implementer = eventImplementerInput.value.trim();
    const description = eventDescriptionInput.value.trim();

    if (
      !title ||
      !category ||
      !startDate ||
      !responsible ||
      !implementer
    ) {
      alert("Mohon lengkapi semua kolom wajib.");
      return;
    }

    if (!categoryColors[category]) {
      alert("Kategori kegiatan tidak valid.");
      return;
    }

    try {
      if (!isDateWithinAcademicYear(startDate)) {
        alert(
          "Tanggal kegiatan harus berada dalam tahun ajaran " +
          academicYearInput.value + "."
        );
        return;
      }

      if (endDate) {
        if (endDate < startDate) {
          alert("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
          return;
        }

        if (!isDateWithinAcademicYear(endDate)) {
          alert(
            "Tanggal selesai harus berada dalam tahun ajaran " +
            academicYearInput.value + "."
          );
          return;
        }
      }

      const { startYear, endYear } = getAcademicYearParts();
      const semester = getSemester(startDate);

      if (
        (semester === "Ganjil" && !startDate.startsWith(String(startYear))) ||
        (semester === "Genap" && !startDate.startsWith(String(endYear)))
      ) {
        alert("Tanggal kegiatan tidak sesuai dengan tahun ajaran.");
        return;
      }

      saveEventButton.disabled = true;
      saveEventButton.textContent = "Menyimpan...";

      const { error } = await client
        .from("academic_events")
        .insert({
          title: title,
          description: description || null,
          start_date: startDate,
          end_date: endDate,
          category: category,
          responsible_person: responsible,
          implementing_person: implementer,
          academic_year: academicYearInput.value.trim(),
          semester: semester,
          is_published: false
        });

      if (error) {
        console.error("Gagal menyimpan kegiatan:", error.message);
        alert("Gagal menyimpan kegiatan: " + error.message);
        return;
      }

      alert("Kegiatan berhasil disimpan.");

      closeEventModal();
      await loadEvents();

    } catch (error) {
      console.error("Kesalahan penyimpanan:", error);
      alert(error.message || "Terjadi kesalahan saat menyimpan kegiatan.");

    } finally {
      saveEventButton.disabled = false;
      saveEventButton.textContent = "Simpan Kegiatan";
    }
  });

  // MENGAMBIL KEGIATAN BERDASARKAN TANGGAL

  function getEventsForDate(dateString) {
    return events.filter(function (item) {
      const start = item.start_date;
      const end = item.end_date || item.start_date;

      return dateString >= start && dateString <= end;
    });
  }

  // MENGAMBIL KEGIATAN YANG BERSINGGUNGAN DENGAN BULAN

  function getEventsForMonth(year, month) {
    const monthStart = [
      year,
      String(month + 1).padStart(2, "0"),
      "01"
    ].join("-");

    const lastDay = new Date(year, month + 1, 0).getDate();

    const monthEnd = [
      year,
      String(month + 1).padStart(2, "0"),
      String(lastDay).padStart(2, "0")
    ].join("-");

    return events
      .filter(function (item) {
        const start = item.start_date;
        const end = item.end_date || item.start_date;

        return start <= monthEnd && end >= monthStart;
      })
      .sort(function (a, b) {
        return a.start_date.localeCompare(b.start_date);
      });
  }
  // MENGHITUNG REKAPITULASI SEMESTER

function calculateSemesterRecap(startDate, endDate) {
  let weekdays = 0;

  const holidayDates = new Set();
  const examDates = new Set();

  const currentDate = new Date(startDate + "T12:00:00");
  const lastDate = new Date(endDate + "T12:00:00");

  while (currentDate <= lastDate) {
    const day = currentDate.getDay();

    // Hanya menghitung Senin sampai Jumat
    if (day >= 1 && day <= 5) {
      weekdays++;

      const dateString = [
        currentDate.getFullYear(),
        String(currentDate.getMonth() + 1).padStart(2, "0"),
        String(currentDate.getDate()).padStart(2, "0")
      ].join("-");

      const dailyEvents = getEventsForDate(dateString);

      dailyEvents.forEach(function (item) {
        if (item.category === "Libur dan Hari Besar") {
          holidayDates.add(dateString);
        }

        if (item.category === "Ujian dan Penilaian") {
          examDates.add(dateString);
        }
      });
    }

    currentDate.setDate(currentDate.getDate() + 1);
  }

  const excludedDates = new Set([
    ...holidayDates,
    ...examDates
  ]);

  return {
    effectiveDays: weekdays - excludedDates.size,
    holidayDays: holidayDates.size,
    examDays: examDates.size
  };
}
// MENAMPILKAN REKAPITULASI SEMESTER

function renderSemesterRecap(container, startDate, endDate) {
  const recap = calculateSemesterRecap(startDate, endDate);

  container.innerHTML = `
    <div class="recap-card">
      <h3>Rekapitulasi Kalender Pendidikan</h3>

      <div class="recap-items">
        <div class="recap-item">
          <span>Hari Efektif</span>
          <strong>${recap.effectiveDays} hari</strong>
        </div>

        <div class="recap-item">
          <span>Hari Libur</span>
          <strong>${recap.holidayDays} hari</strong>
        </div>

        <div class="recap-item">
          <span>Hari Ujian</span>
          <strong>${recap.examDays} hari</strong>
        </div>
      </div>
    </div>
  `;
}
  // MENAMPILKAN KALENDER 12 BULAN

  function renderCalendar() {
    ganjilContainer.innerHTML = "";
    genapContainer.innerHTML = "";

    let parts;

    try {
      parts = getAcademicYearParts();
    } catch (error) {
      alert(error.message);
      return;
    }
    

    const { startYear, endYear } = parts;

    for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
      const month = (6 + monthIndex) % 12;
      const year = monthIndex < 6 ? startYear : endYear;

      const card = createMonth(month, year);

            if (monthIndex < 6) {
        ganjilContainer.appendChild(card);
      } else {
        genapContainer.appendChild(card);
      }
    }
        // REKAPITULASI SEMESTER GANJIL
    renderSemesterRecap(
      recapGanjil,
      `${startYear}-07-01`,
      `${startYear}-12-31`
    );

    // REKAPITULASI SEMESTER GENAP
    renderSemesterRecap(
      recapGenap,
      `${endYear}-01-01`,
      `${endYear}-06-30`
    );

    // Kembali ke semester ganjil setelah kalender dimuat
    updateSemesterSlide();
  }

  // MEMBUAT KALENDER SETIAP BULAN

  function createMonth(month, year) {
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();

    const card = document.createElement("article");
    card.className = "month-card";

    const title = document.createElement("div");
    title.className = "month-title";
    title.textContent = monthNames[month] + " " + year;

    const grid = document.createElement("div");
    grid.className = "calendar-grid";

    dayNames.forEach(function (day) {
      const cell = document.createElement("div");
      cell.className = "day-name";
      cell.textContent = day;
      grid.appendChild(cell);
    });

    for (let i = 0; i < firstDay; i++) {
      const empty = document.createElement("div");
      empty.className = "day-cell empty";
      grid.appendChild(empty);
    }

    const today = new Date();

    for (let day = 1; day <= totalDays; day++) {
      const date = new Date(year, month, day);

      const dateString = [
        year,
        String(month + 1).padStart(2, "0"),
        String(day).padStart(2, "0")
      ].join("-");

      const cell = document.createElement("div");
      cell.className = "day-cell";

      const number = document.createElement("span");
      number.textContent = day;
      cell.appendChild(number);

      if (date.getDay() === 0 || date.getDay() === 6) {
        cell.classList.add("weekend");
      }

      if (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      ) {
        cell.classList.add("today");
      }

      const dayEvents = getEventsForDate(dateString);

      if (dayEvents.length) {
        cell.classList.add("has-event");
        cell.title = dayEvents.map(item => item.title).join(", ");

        const marker = document.createElement("div");
        marker.className = "event-markers";

        dayEvents.forEach(function (item) {
          const dot = document.createElement("span");
          dot.className = "event-dot";
          dot.style.backgroundColor =
            categoryColors[item.category] || categoryColors["Lainnya"];

          marker.appendChild(dot);
        });

        cell.appendChild(marker);

        cell.addEventListener("click", function () {
          showEventDetails(dateString, dayEvents);
        });
      }

      grid.appendChild(cell);
    }

    card.appendChild(title);
    card.appendChild(grid);

    // DAFTAR KEGIATAN DI BAWAH KALENDER

    const monthEvents = getEventsForMonth(year, month);
    const agenda = createMonthAgenda(monthEvents);

    card.appendChild(agenda);

    return card;
  }

  // MEMBUAT DAFTAR KEGIATAN BULANAN

  

function createMonthAgenda(monthEvents) {
  const agenda = document.createElement("div");
  agenda.className = "month-agenda";

  const heading = document.createElement("div");
  heading.className = "month-agenda-heading";
  heading.textContent = "DAFTAR KEGIATAN (" + monthEvents.length + ")";

  agenda.appendChild(heading);

  if (!monthEvents.length) {
    const empty = document.createElement("div");
    empty.className = "month-agenda-empty";
    empty.textContent = "Belum ada kegiatan.";
    agenda.appendChild(empty);
    return agenda;
  }

  const list = document.createElement("div");
  agenda.appendChild(list);

  const initialLimit = 3;
  let expanded = false;
  const eventItems = [];

  monthEvents.forEach(function (item, index) {
    const eventItem = document.createElement("div");
    eventItem.className = "month-agenda-item";

    eventItem.style.borderLeftColor =
      categoryColors[item.category] || categoryColors["Lainnya"];

    const date = document.createElement("div");
    date.className = "month-agenda-date";

    const start = new Date(item.start_date + "T00:00:00");
    const end = new Date(
      (item.end_date || item.start_date) + "T00:00:00"
    );

    const formatDate = function (value) {
      return value.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
      });
    };

    date.textContent =
      item.end_date && item.end_date !== item.start_date
        ? formatDate(start) + " – " + formatDate(end)
        : formatDate(start);

    const title = document.createElement("div");
    title.className = "month-agenda-title";
    title.textContent = item.title;

    const category = document.createElement("span");
    category.className = "month-agenda-category";
    category.textContent = item.category || "Lainnya";

    category.style.color =
      categoryColors[item.category] || categoryColors["Lainnya"];

    const meta = document.createElement("div");
    meta.className = "month-agenda-meta month-agenda-responsible";

    meta.textContent =
      "Penanggung jawab: " + (item.responsible_person || "-") +
      " | Pelaksana: " + (item.implementing_person || "-");

    eventItem.appendChild(date);
    eventItem.appendChild(title);
    eventItem.appendChild(category);
    eventItem.appendChild(meta);

    if (item.description) {
      const description = document.createElement("div");
      description.className = "month-agenda-meta month-agenda-description";
      description.textContent = "Keterangan: " + item.description;
      eventItem.appendChild(description);
    }

    if (index >= initialLimit) {
      eventItem.style.display = "none";
    }

    list.appendChild(eventItem);
    eventItems.push(eventItem);
  });

  if (monthEvents.length > initialLimit) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "month-agenda-toggle";
    toggle.textContent =
      "Lihat seluruh kegiatan (" + monthEvents.length + ")";

    toggle.addEventListener("click", function () {
      expanded = !expanded;

      eventItems.forEach(function (item, index) {
        item.style.display =
          expanded || index < initialLimit ? "" : "none";
      });

      toggle.textContent = expanded
        ? "Tampilkan lebih sedikit"
        : "Lihat seluruh kegiatan (" + monthEvents.length + ")";
    });

    agenda.appendChild(toggle);
  }

  return agenda;
}

// MENAMPILKAN SELURUH KEGIATAN SAAT CETAK
window.addEventListener("beforeprint", function () {
  document.querySelectorAll(".month-agenda-item").forEach(function (item) {
    item.style.display = "";
  });
});

// MENGEMBALIKAN TAMPILAN SETELAH CETAK
window.addEventListener("afterprint", function () {
  document.querySelectorAll(".month-agenda").forEach(function (agenda) {
    const items = agenda.querySelectorAll(".month-agenda-item");

    items.forEach(function (item, index) {
      item.style.display = index < 3 ? "" : "none";
    });
  });
});


  // DETAIL KEGIATAN SAAT TANGGAL DIKLIK

  function showEventDetails(dateString, dayEvents) {
    const details = dayEvents.map(function (item) {
      return [
        item.title,
        "Kategori: " + (item.category || "Lainnya"),
        "Penanggung jawab: " + (item.responsible_person || "-"),
        "Pelaksana: " + (item.implementing_person || "-"),
        "Deskripsi: " + (item.description || "-")
      ].join("\n");
    }).join("\n\n--------------------\n\n");

    alert(
      "KEGIATAN TANGGAL " + dateString + "\n\n" + details
    );
  }

  // AUTENTIKASI DAN INISIALISASI

  async function initialize() {
    if (!client) {
      window.location.replace("login.html");
      return;
    }

    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError || !sessionData.session) {
      window.location.replace("login.html");
      return;
    }

    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("role, is_active")
      .eq("user_id", sessionData.session.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      !profile.is_active ||
      !["admin", "wakakur"].includes(profile.role)
    ) {
      await client.auth.signOut();
      window.location.replace("login.html");
      return;
    }

    await loadEvents();
  }

  initialize().catch(function (error) {
    console.error("Kesalahan kalender:", error);
  });

})();
