import { V, c, sanitizeClientCountryCodeInput } from "../utils.js";
import { useLayoutProfileContext } from "../AppContext.jsx";
import UserManagementModal from "../components/UserManagementModal.jsx";
import SystemTimeZoneSetting from "../components/SystemTimeZoneSetting.jsx";

const DEFAULT_BREAKDOWN_TEMPLATE =
  "DESGLOSE DE TU CUENTA:\n\n{items}\n{balance_line}\n\n*{total_label}: ${total}*\n\nPara poder pasar a caja ocupo la confirmacion de tu pago 💳 🤗\n\nTe lo puedo asegurar por 10 minutos en lo que haces transferencia.💕";

const APP_COMMIT_SHA =
  typeof __APP_COMMIT_SHA__ === "string" && __APP_COMMIT_SHA__
    ? __APP_COMMIT_SHA__
    : "unknown";

const ProfileSection = V.memo(function ProfileSection() {
  const {
    user,
    isDesktopLayout,
    layoutMode,
    saveLayoutMode,
    themeMode,
    saveThemeMode,
    defaultBreakdownTemplate,
    persistDefaultBreakdownTemplate,
    profileSettingsForm,
    setProfileSettingsForm,
    profileSettingsSaving,
    saveProfileSettings,
    handleLogout,
    refreshUsers,
    users,
    createUserRecord,
    saveUserRecord,
    deleteUserRecord,
    activeRole,
    switchDevRole,
  } = useLayoutProfileContext();

  const J = user;
  const profile = (J && J.profile) || {};
  const isBothRole = String(profile.role || "").toUpperCase() === "BOTH";
  const [userManagementOpen, setUserManagementOpen] = V.useState(false);
  const [ownPassword, setOwnPassword] = V.useState("");
  const [ownPasswordSaving, setOwnPasswordSaving] = V.useState(false);

  V.useEffect(() => {
    setOwnPassword("");
    setOwnPasswordSaving(false);
  }, [J && J.id]);

  const normalizeDigits = (value) => String(value || "").replace(/\D+/g, "");
  const profileSettingsChanged =
    String((profileSettingsForm.display_name || "").trim()) !==
      String((profile.display_name || "").trim()) ||
    String((profileSettingsForm.phone_country_code || "").trim()) !==
      String((profile.phone_country_code || "").trim()) ||
    String((profileSettingsForm.phone || "").trim()) !==
      String((profile.phone || "").trim()) ||
    String((profileSettingsForm.waha_api_url || "").trim()) !==
      String((profile.waha_api_url || "").trim()) ||
    String((profileSettingsForm.waha_api_key || "").trim()) !==
      String((profile.waha_api_key || "").trim()) ||
    String((profileSettingsForm.waha_session || "").trim()) !==
      String((profile.waha_session || "").trim()) ||
    (normalizeDigits(profileSettingsForm.waha_phone_prefix) || "521") !==
      (normalizeDigits(profile.waha_phone_prefix) || "521") ||
    String((profileSettingsForm.waha_chat_id_suffix || "").trim()) !==
      String((profile.waha_chat_id_suffix || "").trim());
  const profileSaveDisabled = profileSettingsSaving || !profileSettingsChanged;

  return c.jsxs("div", {
    className: isDesktopLayout
      ? "modern-ui modern-profile grid gap-6 xl:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] items-start"
      : "modern-ui modern-profile space-y-6",
    children: [
      c.jsxs("div", {
        className:
          isDesktopLayout
            ? "modern-card modern-profile-card bg-surface-light p-6 rounded-3xl border shadow-card text-center xl:sticky xl:top-6"
            : "modern-card modern-profile-card bg-surface-light p-6 rounded-2xl border shadow-card text-center",
        children: [
          c.jsx("div", {
            className:
              "w-24 h-24 mx-auto rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-4xl mb-4 border-4 border-white shadow-sm",
            children: String((profileSettingsForm.display_name || "").trim() || J.username)
              .charAt(0)
              .toUpperCase(),
          }),
          c.jsx("h2", {
            className: "text-2xl font-bold text-center",
            children: String((profileSettingsForm.display_name || "").trim()) || J.username,
          }),
          c.jsxs("p", {
            className: "mt-1 text-center text-sm text-text-sub",
            children: ["@", J.username],
          }),
          c.jsx("span", {
            className:
              "inline-block mt-2 px-3 py-1 bg-gray-100 text-gray-700 font-bold text-xs uppercase rounded-full",
            children: profile.role,
          }),
          !!String((profileSettingsForm.phone || "").trim()) &&
            c.jsxs("p", {
              className: "modern-profile-phone mt-4 text-sm text-text-main text-center",
              children: [
                "Tel: ",
                String((profileSettingsForm.phone_country_code || "+52").trim()),
                " ",
                String((profileSettingsForm.phone || "").trim()),
              ],
            }),
          c.jsxs("p", {
            className:
              "mt-4 inline-flex items-center justify-center rounded-lg border border-border-light bg-white/80 px-3 py-1.5 text-[11px] font-bold uppercase text-text-sub dark:border-border-dark dark:bg-slate-900/60 dark:text-white",
            children: ["Version ", APP_COMMIT_SHA],
          }),
          c.jsx("button", {
            onClick: handleLogout,
            className:
              "mt-4 w-full py-4 text-red-600 bg-red-50 hover:bg-red-100 font-bold rounded-xl transition flex justify-center items-center gap-2",
            children: [
              c.jsx("span", {
                className: "material-symbols-outlined",
                children: "logout",
              }),
              "Cerrar sesión",
            ],
          }),
        ],
      }),
      c.jsxs("div", {
        className: isDesktopLayout
          ? "modern-card modern-profile-settings bg-surface-light p-5 rounded-3xl border shadow-card space-y-4"
          : "modern-card modern-profile-settings bg-surface-light p-4 rounded-2xl border shadow-card space-y-3",
        children: [
          c.jsxs("div", {
            className: "space-y-1 pb-1 border-b border-border-light dark:border-border-dark",
            children: [
              c.jsx("p", {
                className: "text-xs text-text-sub",
                children: "Ajustes del perfil y WhatsApp.",
              }),
            ],
          }),
          c.jsxs("div", {
            className: "profile-setting-group space-y-3",
            children: [
              c.jsxs("div", {
                children: [
                  c.jsx("h3", {
                    className: "text-sm font-bold text-text-main",
                    children: "Datos del perfil",
                  }),
                  c.jsx("p", {
                    className: "text-xs text-text-sub mt-1",
                    children: "Nombre, código de país y teléfono del usuario.",
                  }),
                ],
              }),
              c.jsxs("div", {
                className: "grid gap-3 md:grid-cols-3",
                children: [
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "Nombre",
                      }),
                      c.jsx("input", {
                        type: "text",
                        value: profileSettingsForm.display_name,
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            display_name: event.target.value,
                          })),
                        placeholder: J.username,
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "Código de país",
                      }),
                      c.jsx("input", {
                        type: "text",
                        inputMode: "numeric",
                        value: profileSettingsForm.phone_country_code || "+52",
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            phone_country_code: sanitizeClientCountryCodeInput(event.target.value),
                          })),
                        placeholder: "+52",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "Teléfono",
                      }),
                      c.jsx("input", {
                        type: "text",
                        value: profileSettingsForm.phone,
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            phone: event.target.value,
                          })),
                        placeholder: "5512345678",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                ],
              }),
              c.jsxs("div", {
                className:
                  "rounded-2xl border border-border-light dark:border-border-dark bg-white/90 dark:bg-slate-900/60 p-3 space-y-2",
                children: [
                  c.jsxs("div", {
                    children: [
                      c.jsx("h3", {
                        className: "text-sm font-bold text-slate-900 dark:text-slate-100",
                        children: "Seguridad",
                      }),
                      c.jsx("p", {
                        className: "text-[11px] text-slate-500 dark:text-slate-300 mt-0.5",
                        children: "Cambia tu propia contraseña sin afectar otros datos del perfil.",
                      }),
                    ],
                  }),
                  c.jsxs("div", {
                    className: "grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] items-end",
                    children: [
                      c.jsxs("label", {
                        className: "block",
                        children: [
                          c.jsx("span", {
                            className: "block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1",
                            children: "Nueva contraseña",
                          }),
                          c.jsx("input", {
                            type: "password",
                            value: ownPassword,
                            onChange: (event) => setOwnPassword(event.target.value),
                            placeholder: "Escribe tu nueva contraseña",
                            autoComplete: "new-password",
                            className:
                              "w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:bg-slate-950/60 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                          }),
                        ],
                      }),
                      c.jsx("button", {
                        type: "button",
                        onClick: async () => {
                          const nextPassword = String(ownPassword || "").trim();
                          if (!J || !nextPassword || ownPasswordSaving) return;
                          setOwnPasswordSaving(true);
                          try {
                            const updated = await saveUserRecord(J.id, { password: nextPassword });
                            if (updated) {
                              setOwnPassword("");
                            }
                          } finally {
                            setOwnPasswordSaving(false);
                          }
                        },
                        disabled: !String(ownPassword || "").trim() || ownPasswordSaving,
                        className:
                          "md:self-end w-full md:w-auto h-10 px-4 rounded-xl text-xs font-bold transition bg-primary text-white hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed",
                        children: ownPasswordSaving ? "Guardando..." : "Cambiar contraseña",
                      }),
                    ],
                  }),
                ],
              }),
              c.jsxs("div", {
                className: "flex flex-wrap items-center gap-2",
                children: [
                  c.jsxs("span", {
                    className:
                      "inline-flex items-center rounded-full bg-gray-100 dark:bg-gray-800 px-3 py-1 text-[11px] font-semibold text-text-sub",
                    children: ["Usuario: @", J.username],
                  }),
                  c.jsx("button", {
                    type: "button",
                    onClick: saveProfileSettings,
                    disabled: profileSaveDisabled,
                    className:
                      `px-4 py-2 rounded-xl text-xs font-bold transition ${
                        profileSaveDisabled
                          ? "bg-gray-200 text-gray-400 dark:bg-gray-800 dark:text-gray-500 cursor-not-allowed"
                          : "bg-primary text-white hover:bg-primary-dark"
                      }`,
                    children: profileSettingsSaving ? "Guardando..." : "Guardar datos",
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("div", {
            className: "profile-setting-group space-y-2",
            children: [
              c.jsxs("div", {
                children: [
                  c.jsx("h3", {
                    className: "text-sm font-bold text-text-main",
                    children: "Vista de la app",
                  }),
                  c.jsx("p", {
                    className: "text-xs text-text-sub mt-1",
                    children: "Esta preferencia se guarda por perfil y se aplica al iniciar sesi\u00f3n.",
                  }),
                ],
              }),
              c.jsxs("div", {
                className: "grid grid-cols-2 rounded-2xl bg-gray-100 dark:bg-gray-800 p-1",
                children: [
                  c.jsx("button", {
                    type: "button",
                    onClick: () => saveLayoutMode("MOBILE"),
                    className:
                      `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        layoutMode === "MOBILE"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                    children: "Movil",
                  }),
                  c.jsx("button", {
                    type: "button",
                    onClick: () => saveLayoutMode("WEB"),
                    className:
                      `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        layoutMode === "WEB"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                    children: "Web",
                  }),
                ],
              }),
            ],
          }),
          c.jsx(SystemTimeZoneSetting, { canEdit: isBothRole }),
          isBothRole &&
            c.jsxs("div", {
              className: "profile-setting-group space-y-2",
              children: [
                c.jsxs("div", {
                  children: [
                    c.jsx("h3", {
                      className: "text-sm font-bold text-text-main",
                      children: "Modo de trabajo",
                    }),
                    c.jsx("p", {
                      className: "text-xs text-text-sub mt-1",
                      children: "Cambia entre las vistas de tienda y oficina sin salir de Settings.",
                    }),
                  ],
                }),
                c.jsxs("div", {
                  className: "grid grid-cols-2 rounded-2xl bg-gray-100 dark:bg-gray-800 p-1",
                  children: [
                    c.jsx("button", {
                      type: "button",
                      onClick: () => switchDevRole("PS"),
                      className: `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        activeRole === "PS"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                      children: "Tienda (PS)",
                    }),
                    c.jsx("button", {
                      type: "button",
                      onClick: () => switchDevRole("AV"),
                      className: `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        activeRole === "AV"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                      children: "Oficina (AV)",
                    }),
                  ],
                }),
              ],
            }),
          c.jsxs("div", {
            className: "profile-setting-group space-y-2",
            children: [
              c.jsxs("div", {
                children: [
                  c.jsx("h3", {
                    className: "text-sm font-bold text-text-main",
                    children: "Modo de color",
                  }),
                  c.jsx("p", {
                    className: "text-xs text-text-sub mt-1",
                    children: "Escoge si la app se ve en modo dia o modo noche.",
                  }),
                ],
              }),
              c.jsxs("div", {
                className: "grid grid-cols-2 rounded-2xl bg-gray-100 dark:bg-gray-800 p-1",
                children: [
                  c.jsx("button", {
                    type: "button",
                    onClick: () => saveThemeMode("LIGHT"),
                    className:
                      `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        themeMode !== "DARK"
                          ? "bg-white text-gray-900 shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                    children: "Modo dia",
                  }),
                  c.jsx("button", {
                    type: "button",
                    onClick: () => saveThemeMode("DARK"),
                    className:
                      `rounded-xl px-3 py-2 text-xs font-bold transition ${
                        themeMode === "DARK"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white"
                      }`,
                    children: "Modo noche",
                  }),
                ],
              }),
            ],
          }),
          c.jsxs("div", {
            children: [
              c.jsx("h3", {
                className: "text-sm font-bold text-text-main",
                children: "Configuración de desglose",
              }),
              c.jsx("p", {
                className: "mt-1 text-xs text-text-sub",
                children: "Editor libre del texto predeterminado. Ya no usa bloques visuales.",
              }),
            ],
          }),
          c.jsx("p", {
            className: "text-[11px] text-text-sub",
            children:
              "Variables disponibles: {title} • {items} • {balance_line} • {total_label} • {total} • {products_total} • {subtotal} • {discount_percentage} • {discount_amount} • {client_name} • {shopping_name}",
          }),
          c.jsx("textarea", {
            value: defaultBreakdownTemplate,
            onChange: (event) => {
              persistDefaultBreakdownTemplate(event.target.value);
            },
            rows: 10,
            className:
              "w-full rounded-xl border border-border-light dark:border-border-dark bg-white dark:bg-gray-900 px-3 py-3 text-xs text-text-main dark:text-white outline-none focus:ring-2 focus:ring-primary/40 whitespace-pre-wrap",
          }),
          c.jsxs("div", {
            className: "flex items-center gap-2",
            children: [
              c.jsx("button", {
                type: "button",
                onClick: () => persistDefaultBreakdownTemplate(DEFAULT_BREAKDOWN_TEMPLATE),
                className:
                  "px-3 py-2 rounded-lg bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200 text-xs font-bold",
                children: "Restablecer",
              }),
              c.jsx("p", {
                className: "text-[11px] text-text-sub",
                children: "Se guarda en este navegador y puedes editarlo manualmente.",
              }),
            ],
          }),
          c.jsxs("div", {
            className:
              "rounded-2xl border border-border-light dark:border-border-dark px-4 py-4 space-y-3",
            children: [
              c.jsxs("div", {
                children: [
                  c.jsx("h3", {
                    className: "text-sm font-bold text-text-main",
                    children: "WAHA WhatsApp",
                  }),
                  c.jsx("p", {
                    className: "mt-1 text-xs text-text-sub",
                    children: "Datos usados para enviar los desgloses directos por WhatsApp.",
                  }),
                ],
              }),
              c.jsxs("div", {
                className: "grid gap-3 md:grid-cols-2",
                children: [
                  c.jsxs("label", {
                    className: "block md:col-span-2",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "URL sendText",
                      }),
                      c.jsx("input", {
                        type: "url",
                        value: profileSettingsForm.waha_api_url || "",
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            waha_api_url: event.target.value,
                          })),
                        placeholder: "https://waha.servidorfs.com/api/sendText",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "X-Api-Key",
                      }),
                      c.jsx("input", {
                        type: "password",
                        value: profileSettingsForm.waha_api_key || "",
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            waha_api_key: event.target.value,
                          })),
                        placeholder: "API key de WAHA",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "Session",
                      }),
                      c.jsx("input", {
                        type: "text",
                        value: profileSettingsForm.waha_session || "",
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            waha_session: event.target.value,
                          })),
                        placeholder: "default",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                  c.jsxs("label", {
                    className: "block",
                    children: [
                      c.jsx("span", {
                        className: "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1",
                        children: "Sufijo chatId",
                      }),
                      c.jsx("input", {
                        type: "text",
                        value: profileSettingsForm.waha_chat_id_suffix || "",
                        onChange: (event) =>
                          setProfileSettingsForm((current) => ({
                            ...current,
                            waha_chat_id_suffix: event.target.value,
                          })),
                        placeholder: "@c.us",
                        className:
                          "w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700 text-sm outline-none focus:ring-2 focus:ring-primary/40",
                      }),
                    ],
                  }),
                ],
              }),
              c.jsx("p", {
                className: "text-[11px] text-text-sub",
                children: "El chatId se arma automaticamente para WAHA con el codigo de pais y el telefono.",
              }),
              c.jsx("button", {
                type: "button",
                onClick: saveProfileSettings,
                disabled: profileSaveDisabled,
                className:
                  `px-4 py-2 rounded-xl text-xs font-bold transition ${
                    profileSaveDisabled
                      ? "bg-gray-200 text-gray-400 dark:bg-gray-800 dark:text-gray-500 cursor-not-allowed"
                      : "bg-primary text-white hover:bg-primary-dark"
                  }`,
                children: profileSettingsSaving ? "Guardando..." : "Guardar WAHA",
              }),
            ],
          }),
          isBothRole &&
            c.jsx("button", {
              type: "button",
              onClick: async () => {
                if (typeof refreshUsers === "function") {
                  await refreshUsers();
                }
                setUserManagementOpen(true);
              },
              className:
                "w-full px-4 py-3 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 text-sm font-bold transition",
              children: "Editar usuarios",
            }),
        ],
      }),
      isBothRole &&
        c.jsx(UserManagementModal, {
          open: userManagementOpen,
          users,
          currentUserId: J && J.id,
          createUserRecord,
          saveUserRecord,
          deleteUserRecord,
          onClose: () => setUserManagementOpen(false),
        }),
    ],
  });
});

export default ProfileSection;
