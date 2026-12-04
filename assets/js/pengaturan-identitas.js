
(async function () {
  const client = window.supabaseClient;

  const status = document.getElementById("status");
  const logoPreview = document.getElementById("logoPreview");
  const photoPreview = document.getElementById("photoPreview");

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.style.color = isError ? "#b00020" : "#166534";
  }

  if (!client) {
    window.location.replace("login.html");
    return;
  }

  // Periksa sesi login
  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.replace("login.html");
    return;
  }

  const user = sessionData.session.user;

  // Periksa role pengguna
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("role, is_active")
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
    return;
  }

  // Ambil identitas website saat ini
  async function loadSettings() {
    const { data, error } = await client
      .from("site_settings")
      .select("logo_url, wakakur_photo_url")
      .eq("id", true)
      .single();

    if (error) throw error;

    logoPreview.src = data.logo_url || "";
    photoPreview.src = data.wakakur_photo_url || "";
  }

  try {
    await loadSettings();
  } catch (error) {
    console.error(error);
    showStatus("Gagal memuat identitas website.", true);
  }

  // Pratinjau gambar sebelum diunggah
  function previewFile(input, preview) {
    const file = input.files[0];
    if (!file) return;

    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      showStatus("Format harus PNG, JPG, atau WebP.", true);
      input.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showStatus("Ukuran gambar maksimal 5 MB.", true);
      input.value = "";
      return;
    }

    preview.src = URL.createObjectURL(file);
    showStatus("Pratinjau gambar siap. Klik tombol ganti untuk mengunggah.");
  }

  const logoInput = document.getElementById("logoInput");
  const photoInput = document.getElementById("photoInput");

  logoInput.addEventListener("change", () => {
    previewFile(logoInput, logoPreview);
  });

  photoInput.addEventListener("change", () => {
    previewFile(photoInput, photoPreview);
  });

  // Proses unggah dan simpan URL
  async function uploadImage(file, type, button) {
    if (!file) {
      showStatus("Pilih gambar terlebih dahulu.", true);
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      showStatus("Format gambar tidak didukung.", true);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showStatus("Ukuran gambar maksimal 5 MB.", true);
      return;
    }

    const extension = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp"
    }[file.type];

    const fileName = `${type}.${extension}`;

    const oldText = button.textContent;
    button.disabled = true;
    button.textContent = "Mengunggah...";

    try {
      const { error: uploadError } = await client.storage
        .from("identitas-website")
        .upload(fileName, file, {
          upsert: true,
          contentType: file.type,
          cacheControl: "0"
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = client.storage
        .from("identitas-website")
        .getPublicUrl(fileName);

      const imageUrl =
        `${publicData.publicUrl}?v=${Date.now()}`;

      const updateData = {
        updated_at: new Date().toISOString()
      };

      if (type === "logo-sekolah") {
        updateData.logo_url = imageUrl;
      } else {
        updateData.wakakur_photo_url = imageUrl;
      }

      const { error: updateError } = await client
        .from("site_settings")
        .update(updateData)
        .eq("id", true);

      if (updateError) throw updateError;

      if (type === "logo-sekolah") {
        logoPreview.src = imageUrl;
        logoInput.value = "";
      } else {
        photoPreview.src = imageUrl;
        photoInput.value = "";
      }

      showStatus("Gambar berhasil diperbarui.");

    } catch (error) {
      console.error(error);
      showStatus(
        "Gagal memperbarui gambar: " + error.message,
        true
      );
    } finally {
      button.disabled = false;
      button.textContent = oldText;
    }
  }

  document.getElementById("saveLogo").addEventListener("click", function () {
    uploadImage(logoInput.files[0], "logo-sekolah", this);
  });

  document.getElementById("savePhoto").addEventListener("click", function () {
    uploadImage(photoInput.files[0], "foto-wakakur", this);
  });

})();

