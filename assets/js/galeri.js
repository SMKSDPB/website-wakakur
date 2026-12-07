
(function () {
  const client = window.supabaseClient;

  const galleryGrid = document.getElementById("galleryGrid");
  const galleryCategories = document.getElementById("galleryCategories");

  if (!client || !galleryGrid || !galleryCategories) return;

  let activeCategory = "guru_tendik";
  let galleryData = [];

  function showMessage(title, description) {
    galleryGrid.replaceChildren();

    const message = document.createElement("div");
    message.className = "empty-state";

    const heading = document.createElement("strong");
    heading.textContent = title;

    const paragraph = document.createElement("p");
    paragraph.textContent = description;

    message.append(heading, paragraph);
    galleryGrid.appendChild(message);
  }

  function renderGallery() {
    const filtered = galleryData.filter(
      item => item.category === activeCategory
    );

    galleryGrid.replaceChildren();

    if (filtered.length === 0) {
      showMessage(
        "Belum ada foto dalam kategori ini.",
        "Foto akan ditampilkan setelah ditambahkan dan diterbitkan melalui Dashboard Admin."
      );
      return;
    }

    filtered.forEach(item => {
      const card = document.createElement("article");
      card.className = "gallery-card";

      const image = document.createElement("img");

      image.src = client.storage
        .from("galeri-sekolah")
        .getPublicUrl(item.image_path).data.publicUrl;

      image.alt = item.image_alt || item.title;
      image.loading = "lazy";

      const caption = document.createElement("div");
      caption.className = "gallery-caption";

      const title = document.createElement("strong");
      title.textContent = item.title;

      caption.appendChild(title);
      card.append(image, caption);

      // FUNGSI MEMPERBESAR FOTO
      image.addEventListener("click", function () {
        const overlay = document.createElement("div");
        overlay.className = "gallery-lightbox";

        const enlargedImage = document.createElement("img");
        enlargedImage.src = image.src;
        enlargedImage.alt = image.alt;

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "gallery-lightbox-close";
        closeButton.textContent = "×";
        closeButton.setAttribute("aria-label", "Tutup foto");

        function closeLightbox() {
          overlay.remove();
          document.removeEventListener("keydown", handleKeydown);
        }

        function handleKeydown(event) {
          if (event.key === "Escape") {
            closeLightbox();
          }
        }

        closeButton.addEventListener("click", closeLightbox);

        overlay.addEventListener("click", function (event) {
          if (event.target === overlay) {
            closeLightbox();
          }
        });

        overlay.append(enlargedImage, closeButton);
        document.body.appendChild(overlay);

        document.addEventListener("keydown", handleKeydown);
        closeButton.focus();
      });

      galleryGrid.appendChild(card);
    });
  }

  // MENGAMBIL FOTO DARI SUPABASE
  async function loadGallery() {
    showMessage(
      "Memuat galeri...",
      "Mengambil foto yang telah diterbitkan."
    );

    const { data, error } = await client
      .from("school_gallery")
      .select("id, title, category, image_path, image_alt, display_order, created_at")
      .eq("is_published", true)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Gagal memuat galeri:", error);

      showMessage(
        "Galeri belum dapat dimuat.",
        "Silakan coba kembali beberapa saat lagi."
      );

      return;
    }

    galleryData = data || [];
    renderGallery();
  }

  // FILTER KATEGORI
  galleryCategories.addEventListener("click", function (event) {
    const button = event.target.closest(".gallery-filter");

    if (!button) return;

    activeCategory = button.dataset.category;

    galleryCategories
      .querySelectorAll(".gallery-filter")
      .forEach(item => {
        const isActive = item === button;

        item.classList.toggle("active", isActive);
        item.setAttribute("aria-pressed", String(isActive));
      });

    renderGallery();
  });

  galleryCategories.querySelectorAll(".gallery-filter").forEach(button => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.category === activeCategory)
    );
  });

  loadGallery();
})();
