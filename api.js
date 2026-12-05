const StudyMateApi = {
  baseUrl: "",

  async request(path, options = {}) {
    const token = localStorage.getItem("studyMateToken");
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(this.baseUrl + path, { ...options, headers });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      throw new Error(data?.error || "Request failed.");
    }
    return data;
  },

  get(path) {
    return this.request(path);
  },

  post(path, body) {
    return this.request(path, { method: "POST", body: JSON.stringify(body) });
  },

  patch(path, body) {
    return this.request(path, { method: "PATCH", body: JSON.stringify(body) });
  },

  delete(path) {
    return this.request(path, { method: "DELETE" });
  },

  requireLogin() {
    if (!localStorage.getItem("studyMateToken")) {
      window.location.href = "login.html";
      return false;
    }
    return true;
  }
};
