// Homologation-only IDs; a legacy spelling is accepted for isolated projects.
export const isHomologationProject = id => typeof id === 'string' && (
  /^itaenergyfit-hml-[a-z0-9][a-z0-9-]{0,11}[a-z0-9]$/.test(id) || /^itaenergyfit-html-20[0-9]{2}$/.test(id)
);
