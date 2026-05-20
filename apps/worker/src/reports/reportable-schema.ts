import { ModelMeta } from '@ga10/shared';

/**
 * Manifiesto estático inmutable que define la lista blanca de modelos, campos
 * y tipos de datos autorizados para la construcción dinámica de reportes.
 * Cualquier campo o relación no especificada aquí será rechazada inmediatamente.
 */
export const REPORTABLE_MODELS: Record<string, ModelMeta> = {
  beneficiary: {
    name: 'beneficiary',
    fields: {
      id: { dataType: 'string', label: 'ID' },
      firstName: { dataType: 'string', label: 'First Name' },
      lastName: { dataType: 'string', label: 'Last Name' },
      email: { dataType: 'string', label: 'Email' },
      status: { dataType: 'string', label: 'Status' },
      genderCt: { dataType: 'string', label: 'Gender Category' },
      cityCt: { dataType: 'string', label: 'City Category' },
      birthDate: { dataType: 'datetime', label: 'Birth Date' },
      officeId: { dataType: 'string', label: 'Office ID' },
      createdAt: { dataType: 'datetime', label: 'Created At' },
    },
    relations: ['office'],
  },
  office: {
    name: 'office',
    fields: {
      id: { dataType: 'string', label: 'ID' },
      name: { dataType: 'string', label: 'Name' },
      code: { dataType: 'string', label: 'Code' },
      active: { dataType: 'boolean', label: 'Active' },
      typeId: { dataType: 'string', label: 'Type ID' },
      parentId: { dataType: 'string', label: 'Parent ID' },
      createdAt: { dataType: 'datetime', label: 'Created At' },
      countryCt: { dataType: 'string', label: 'Country Category' },
      address: { dataType: 'string', label: 'Address' },
      regionCt: { dataType: 'string', label: 'Region Category' },
      cityCt: { dataType: 'string', label: 'City Category' },
      gpsCoordinates: { dataType: 'string', label: 'GPS Coordinates' },
      hours: { dataType: 'string', label: 'Hours' },
      phone: { dataType: 'string', label: 'Phone' },
      notes: { dataType: 'string', label: 'Notes' },
      softDelete: { dataType: 'boolean', label: 'Soft Delete' },
      objectField: { dataType: 'string', label: 'Object Field' },
    },
    relations: [],
  },
  user: {
    name: 'user',
    fields: {
      id: { dataType: 'string', label: 'ID' },
      firstName: { dataType: 'string', label: 'First Name' },
      lastName: { dataType: 'string', label: 'Last Name' },
      phone: { dataType: 'string', label: 'Phone' },
      birthDate: { dataType: 'datetime', label: 'Birth Date' },
      username: { dataType: 'string', label: 'Username' },
      address: { dataType: 'string', label: 'Address' },
      email: { dataType: 'string', label: 'Email' },
      status: { dataType: 'string', label: 'Status' },
      softDelete: { dataType: 'boolean', label: 'Soft Delete' },
      objectField: { dataType: 'string', label: 'Object Field' },
      createdAt: { dataType: 'datetime', label: 'Created At' },
    },
    relations: [],
  },
  dms: {
    name: 'dms',
    fields: {
      id: { dataType: 'string', label: 'ID' },
      name: { dataType: 'string', label: 'Name' },
      fileName: { dataType: 'string', label: 'File Name' },
      fileSize: { dataType: 'number', label: 'File Size' },
      fileMime: { dataType: 'string', label: 'File Mime' },
      scanStatus: { dataType: 'string', label: 'Scan Status' },
      officeId: { dataType: 'string', label: 'Office ID' },
      createdAt: { dataType: 'datetime', label: 'Created At' },
    },
    relations: ['user'],
  },
};

/**
 * Tabla de adyacencia de relaciones autorizadas y sus correspondientes campos de relación en Prisma.
 */
export const ALLOWED_RELATIONS_PATHS: Record<string, Record<string, string>> = {
  beneficiary: {
    office: 'office',
  },
  dms: {
    user: 'user',
  },
};
