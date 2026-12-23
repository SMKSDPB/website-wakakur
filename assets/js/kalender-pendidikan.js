
(function () {
  "use strict";

  const client = window.supabaseClient;

  const academicYearInput = document.getElementById("academicYear");
  const ganjilContainer = document.getElementById("semesterGanjil");
  const genapContainer = document.getElementById("semesterGenap");

  const categoryColors = {
    "Kegiatan Akademik": "#2563eb",
    "Ujian dan Penilaian": "#dc2626",
    "Supervisi": "#9333ea",
    "Rapat dan Koordinasi": "#d4a017",
    "Libur dan Hari Besar": "#16a34a",
    "Kegiatan Sekolah": "#901518",
    "Lainnya": "#6b7280"
  };

  const monthNames = [
    "JANUARI", "FEBRUARI", "MARET", "APRIL",
    "MEI", "JUNI", "JULI", "AGUSTUS",
    "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"
  ];

  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

  let events = [];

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

  function getEventsForDate(dateString) {
    return events.filter(function (event) {
      const start = event.start_date;
      const end = event.end_date || event.start_date;

      return dateString >= start && dateString <= end;
    });
  }

  function renderCalendar() {
    ganjilContainer.innerHTML = "";
    genapContainer.innerHTML = "";

    const parts = academicYearInput.value.split("/");
    const startYear = Number(parts[0]);
    const endYear = Number(parts[1]);

    if (
      !Number.isInteger(startYear) ||
      !Number.isInteger(endYear) ||
      endYear !== startYear + 1
    ) {
      alert("Format tahun ajaran harus seperti 2026/2027.");
      return;
    }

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
  }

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

    return card;
  }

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
