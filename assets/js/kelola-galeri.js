
(function () {
  const client = window.supabaseClient;

  const $ = (id) => document.getElementById(id);

  const form = $("galleryForm");
  const tableBody = $("galleryTableBody");
  const messageBox = $("galleryMessage");
  const imageInput = $("galleryImage");
  const preview = $("galleryPreview");

  if (!client || !form || !tableBody) {
    console.error("Supabase client atau elemen halaman galeri tidak ditemukan.");
    return;
  }

  const BUCKET = "galeri-sekolah";
  const MAX_FILE_SIZE = 5 * 1024 * 1024;

  const categories = {
    guru_tendik: "Guru dan Tenaga Kependidikan",
    perhotelan: "Perhotelan",
    ulp: "Usaha Layanan Pariwisata",
    fasilitas: "Fasilitas",
    alumni: "Alumni"
  };

  let editingItem = null;
  let galleryData = [];

  // =====================================
  // PEMERIKSAAN AKSES ADMIN / WAKAKUR
  // =====================================

  async function checkAccess() {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError || !sessionData.session) {
      window.location.replace("login.html");
      return false;
    }

    const user = sessionData.session.user;

    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("full_name, role, is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      !profile.is_active ||
      !["admin", "wakakur"].includes(profile.role)
    ) {
      await client.auth.signOut();
      window.location.replace("login.html");
      return false;
    }

    return true;
  }

  // =====================================
  // PESAN INFORMASI
  // =====================================

  function showMessage(text, type = "success") {
    messageBox.textContent = text;
    messageBox.className = `message ${type}`;
  }

  function clearMessage() {
    messageBox.textContent = "";
    messageBox.className = "message";
  }

  // =====================================
  // URL FOTO
  // =====================================

  function getImageUrl(path) {
    const { data } = client.storage
      .from(BUCKET)
      .getPublicUrl(path);

    return data.publicUrl;
  }

  // =====================================
  // VALIDASI FILE FOTO
  // =====================================

  function validateImage(file) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      return "Format foto harus JPG, PNG, atau WebP.";
    }

    if (file.size > MAX_FILE_SIZE) {
      return "Ukuran foto melebihi batas maksimal 5 MB.";
    }

    return null;
  }

  function createImagePath(file) {
    const extension = file.name.split(".").pop().toLowerCase();
    const uniqueName =
      `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    return `galeri/${uniqueName}.${extension}`;
  }

  async function uploadImage(file) {
    const path = createImagePath(file);

    const { error } = await client.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type
      });

    if (error) {
      throw new Error("Gagal mengunggah foto: " + error.message);
    }

    return path;
  }

  async function removeImage(path) {
    if (!path) return;

    const { error } = await client.storage
      .from(BUCKET)
      .remove([path]);

    if (error) {
      console.error("Gagal menghapus file foto:", error);
      throw error;
    }
  }

  // =====================================
  // PRATINJAU FOTO
  // =====================================

  imageInput.addEventListener("change", function () {
    clearMessage();

    const file = imageInput.files[0];

    if (!file) {
      preview.removeAttribute("src");
      preview.style.display = "none";
      return;
    }

    const validationError = validateImage(file);

    if (validationError) {
      showMessage(validationError, "error");
      imageInput.value = "";
      preview.removeAttribute("src");
      preview.style.display = "none";
      return;
    }

    const reader = new FileReader();

    reader.onload = function (event) {
      preview.src = event.target.result;
      preview.style.display = "block";
    };

    reader.readAsDataURL(file);
  });

  // =====================================
  // FORMAT STATUS
  // =====================================

  function createStatusBadge(isPublished) {
    const badge = document.createElement("span");

    badge.className = isPublished
      ? "status status-published"
      : "status status-draft";

    badge.textContent = isPublished
      ? "Diterbitkan"
      : "Draft";

    return badge;
  }

  // =====================================
  // TAMPILKAN DAFTAR FOTO
  // =====================================

  function renderGallery() {
    tableBody.replaceChildren();

    if (galleryData.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");

      cell.colSpan = 6;
      cell.className = "empty-row";
      cell.textContent = "Belum ada foto dalam galeri.";

      row.appendChild(cell);
      tableBody.appendChild(row);
      return;
    }

    galleryData.forEach(item => {
      const row = document.createElement("tr");

      // FOTO
      const imageCell = document.createElement("td");
      const image = document.createElement("img");

      image.className = "table-image";
      image.src = getImageUrl(item.image_path);
      image.alt = item.image_alt || item.title;
      image.loading = "lazy";

      imageCell.appendChild(image);

      // JUDUL
      const titleCell = document.createElement("td");
      titleCell.textContent = item.title;

      // KATEGORI
      const categoryCell = document.createElement("td");
      categoryCell.textContent =
        categories[item.category] || item.category;

      // STATUS
      const statusCell = document.createElement("td");
      statusCell.appendChild(
        createStatusBadge(item.is_published)
      );

      // URUTAN
      const orderCell = document.createElement("td");
      orderCell.textContent = item.display_order;

      // TINDAKAN
      const actionCell = document.createElement("td");
      const actions = document.createElement("div");

      actions.className = "table-actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "btn-primary";
      editButton.textContent = "Edit";
      editButton.dataset.action = "edit";
      editButton.dataset.id = item.id;

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "btn-danger";
      deleteButton.textContent = "Hapus";
      deleteButton.dataset.action = "delete";
      deleteButton.dataset.id = item.id;

      actions.append(editButton, deleteButton);
      actionCell.appendChild(actions);

      row.append(
        imageCell,
        titleCell,
        categoryCell,
        statusCell,
        orderCell,
        actionCell
      );

      tableBody.appendChild(row);
    });
  }

  // =====================================
  // AMBIL DATA DARI SUPABASE
  // =====================================

  async function loadGallery() {
    tableBody.innerHTML = `
      <tr>
        <td colspan="6" class="empty-row">
          Memuat data galeri...
        </td>
      </tr>
    `;

    const { data, error } = await client
      .from("school_gallery")
      .select("*")
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Gagal mengambil data galeri:", error);

      tableBody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-row">
            Gagal memuat data galeri. Silakan muat ulang halaman.
          </td>
        </tr>
      `;

      return;
    }

    galleryData = data || [];
    renderGallery();
  }

  // =====================================
  // RESET FORM
  // =====================================

  function resetForm() {
    form.reset();

    $("galleryId").value = "";
    $("galleryOrder").value = "0";

    editingItem = null;

    $("galleryFormHeading").textContent = "Tambah Foto Galeri";
    $("gallerySubmit").textContent = "Simpan Foto";
    $("galleryCancel").hidden = true;

    imageInput.required = true;

    preview.removeAttribute("src");
    preview.style.display = "none";

    clearMessage();
  }

  // =====================================
  // EDIT FOTO
  // =====================================

  function editGallery(id) {
    const item = galleryData.find(row => row.id === id);

    if (!item) {
      showMessage("Data foto tidak ditemukan.", "error");
      return;
    }

    editingItem = item;

    $("galleryId").value = item.id;
    $("galleryTitle").value = item.title;
    $("galleryCategory").value = item.category;
    $("galleryDescription").value = item.description || "";
    $("galleryAlt").value = item.image_alt || "";
    $("galleryOrder").value = item.display_order;
    $("galleryPublished").checked = item.is_published;

    imageInput.value = "";
    imageInput.required = false;

    preview.src = getImageUrl(item.image_path);
    preview.style.display = "block";

    $("galleryFormHeading").textContent = "Edit Foto Galeri";
    $("gallerySubmit").textContent = "Simpan Perubahan";
    $("galleryCancel").hidden = false;

    clearMessage();

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  // =====================================
  // TAMBAH / PERBARUI FOTO
  // =====================================

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    clearMessage();

    const title = $("galleryTitle").value.trim();
    const category = $("galleryCategory").value;
    const description = $("galleryDescription").value.trim();
    const imageAlt = $("galleryAlt").value.trim();
    const displayOrder = Number($("galleryOrder").value);
    const isPublished = $("galleryPublished").checked;
    const file = imageInput.files[0];

    if (!title || !categories[category]) {
      showMessage("Judul dan kategori wajib diisi.", "error");
      return;
    }

    if (
      !Number.isInteger(displayOrder) ||
      displayOrder < 0
    ) {
      showMessage("Urutan tampilan harus berupa angka bulat minimal 0.", "error");
      return;
    }

    if (!editingItem && !file) {
      showMessage("Pilih file foto terlebih dahulu.", "error");
      return;
    }

    if (file) {
      const validationError = validateImage(file);

      if (validationError) {
        showMessage(validationError, "error");
        return;
      }
    }

    const submitButton = $("gallerySubmit");
    submitButton.disabled = true;
    submitButton.textContent = "Menyimpan...";

    let newImagePath = null;

    try {
      let imagePath = editingItem
        ? editingItem.image_path
        : null;

      // Unggah foto baru jika dipilih
      if (file) {
        newImagePath = await uploadImage(file);
        imagePath = newImagePath;
      }

      const payload = {
        title,
        category,
        description: description || null,
        image_path: imagePath,
        image_alt: imageAlt || title,
        display_order: displayOrder,
        is_published: isPublished
      };

      if (editingItem) {
        payload.updated_at = new Date().toISOString();

        const { error } = await client
          .from("school_gallery")
          .update(payload)
          .eq("id", editingItem.id);

        if (error) {
          throw new Error("Gagal memperbarui data: " + error.message);
        }

        // Hapus foto lama setelah data berhasil diperbarui
        if (
          newImagePath &&
          editingItem.image_path !== newImagePath
        ) {
          try {
            await removeImage(editingItem.image_path);
          } catch (cleanupError) {
            console.error(cleanupError);
            showMessage(
              "Data berhasil diperbarui, tetapi file foto lama gagal dihapus dari Storage.",
              "error"
            );
            resetForm();
            await loadGallery();
            return;
          }
        }

        showMessage("Foto galeri berhasil diperbarui.");
      } else {
        const { error } = await client
          .from("school_gallery")
          .insert(payload);

        if (error) {
          throw new Error("Gagal menyimpan data: " + error.message);
        }

        showMessage("Foto galeri berhasil ditambahkan.");
      }

      resetForm();
      await loadGallery();

    } catch (error) {
      console.error(error);

      // Bersihkan foto baru jika penyimpanan database gagal
      if (newImagePath) {
        try {
          await removeImage(newImagePath);
        } catch (cleanupError) {
          console.error("Gagal membersihkan foto baru:", cleanupError);
        }
      }

      showMessage(
        error.message || "Terjadi kesalahan saat menyimpan foto.",
        "error"
      );

    } finally {
      submitButton.disabled = false;

      if (editingItem) {
        submitButton.textContent = "Simpan Perubahan";
      } else {
        submitButton.textContent = "Simpan Foto";
      }
    }
  });

  // =====================================
  // TINDAKAN EDIT DAN HAPUS
  // =====================================

  tableBody.addEventListener("click", async function (event) {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    if (action === "edit") {
      editGallery(id);
      return;
    }

    if (action === "delete") {
      const item = galleryData.find(row => row.id === id);

      if (!item) return;

      const confirmed = window.confirm(
        `Hapus foto "${item.title}" dari galeri?\n\nData dan file foto akan dihapus.`
      );

      if (!confirmed) return;

      button.disabled = true;

      const { error } = await client
        .from("school_gallery")
        .delete()
        .eq("id", id);

      if (error) {
        console.error("Gagal menghapus data:", error);
        showMessage(
          "Gagal menghapus data foto: " + error.message,
          "error"
        );
        button.disabled = false;
        return;
      }

      try {
        await removeImage(item.image_path);

        showMessage("Foto galeri berhasil dihapus.");

      } catch (storageError) {
        console.error(storageError);

        showMessage(
          "Data foto berhasil dihapus, tetapi file di Storage gagal dihapus.",
          "error"
        );
      }

      if (editingItem && editingItem.id === id) {
        resetForm();
      }

      await loadGallery();
    }
  });

  // =====================================
  // BATAL EDIT
  // =====================================

  $("galleryCancel").addEventListener("click", resetForm);

  // =====================================
  // MULAI HALAMAN
  // =====================================

  async function init() {
    const allowed = await checkAccess();

    if (!allowed) return;

    await loadGallery();
  }

  init();
})();
