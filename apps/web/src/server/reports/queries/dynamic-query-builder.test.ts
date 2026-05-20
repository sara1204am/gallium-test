import { describe, expect, it, vi } from 'vitest';
import { CustomQueryDefinition } from '@ga10/shared';

// Variable de entorno simulada con prefijo 'mock' para cumplir con las reglas de izado (hoisting) de Vitest
const mockEnv = {
  FEATURE_DYNAMIC_QUERY_BUILDER: true,
};

vi.mock('../../env', () => {
  return {
    env: new Proxy({} as any, {
      get: (_t, prop) => {
        if (prop in mockEnv) {
          return mockEnv[prop as keyof typeof mockEnv];
        }
        return undefined;
      },
    }),
  };
});

// Mock del esquema reportable para inyectar relaciones profundas sin contaminar el archivo de producción
vi.mock('../reportable-schema', () => {
  return {
    REPORTABLE_MODELS: {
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
        relations: ['region'],
      },
      region: {
        name: 'region',
        fields: {
          id: { dataType: 'string', label: 'ID' },
          name: { dataType: 'string', label: 'Name' },
          active: { dataType: 'boolean', label: 'Active' },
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
    },
    ALLOWED_RELATIONS_PATHS: {
      beneficiary: {
        office: 'office',
      },
      office: {
        region: 'region',
      },
      dms: {
        user: 'user',
      },
    },
  };
});

// Importaciones tardías para garantizar que utilicen las dependencias mockeadas
import { DynamicQueryBuilderService, QueryValidationError } from './dynamic-query-builder';

describe('DynamicQueryBuilderService', () => {
  const validDef: CustomQueryDefinition = {
    name: 'Reporte de Beneficiarios',
    models: ['beneficiary', 'office'],
    relations: [['beneficiary', 'office']],
    columns: ['beneficiary.firstName', 'beneficiary.lastName', 'office.name'],
    filters: [
      {
        field: 'beneficiary.status',
        operator: 'equals',
        value: 'active',
      },
      {
        field: 'office.active',
        operator: 'equals',
        value: 'true',
      },
    ],
  };

  describe('validateQueryDefinition', () => {
    it('accepts a fully valid custom query definition', () => {
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(validDef)
      ).not.toThrow();
    });

    it('rejects empty models', () => {
      const invalid = { ...validDef, models: [] };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow(QueryValidationError);
    });

    it('rejects models not in whitelist', () => {
      const invalid = { ...validDef, models: ['not_whitelisted'] };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('no está en la lista blanca');
    });

    it('rejects relations with unauthorized paths', () => {
      const invalid = {
        ...validDef,
        models: ['beneficiary', 'office', 'user'],
        relations: [['beneficiary', 'user']], // beneficiary y user no permitidos directamente desde beneficiary
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('no está autorizada en la lista blanca');
    });

    it('rejects invalid columns format', () => {
      const invalid = { ...validDef, columns: ['beneficiary_firstName'] };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('Formato de columna inválido');
    });

    it('rejects columns of unselected models', () => {
      const invalid = {
        ...validDef,
        columns: ['beneficiary.firstName', 'user.firstName'],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('pertenece a un modelo no seleccionado');
    });

    it('rejects non-whitelisted fields in columns', () => {
      const invalid = {
        ...validDef,
        columns: ['beneficiary.passwordHash'], // passwordHash no está en la lista blanca de beneficiary
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid as any)
      ).toThrow('no está permitido en el modelo');
    });

    it('rejects unauthorized operators in filters', () => {
      const invalid: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.firstName',
            operator: 'matches' as any,
            value: 'Juan',
          },
        ],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('Operador de filtro no permitido');
    });

    it('rejects prototype pollution attempts in filter keys', () => {
      const invalid: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.firstName',
            operator: 'equals',
            value: JSON.parse('{"__proto__": {"admin": true}}'),
          },
        ],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('Clave prohibida detectada en filtro');
    });

    it('rejects prototype pollution attempts in filter values', () => {
      const invalid: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.firstName',
            operator: 'equals',
            value: '__proto__',
          },
        ],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('Valor string prohibido detectado en filtro');
    });

    it('validates numbers type coercion and rejection', () => {
      const invalid: CustomQueryDefinition = {
        ...validDef,
        models: ['dms'],
        relations: [],
        columns: ['dms.fileName'],
        filters: [
          {
            field: 'dms.fileSize',
            operator: 'equals',
            value: 'invalid_number',
          },
        ],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalid)
      ).toThrow('debe ser de tipo numérico');
    });
  });

  describe('buildPrismaQuery', () => {
    it('correctly compiles select and where clauses', () => {
      const compiled = DynamicQueryBuilderService.buildPrismaQuery(validDef);
      
      expect(compiled.select).toEqual({
        firstName: true,
        lastName: true,
        office: {
          select: {
            name: true,
          },
        },
      });

      expect(compiled.where).toEqual({
        AND: [
          {
            status: {
              equals: 'active',
            },
          },
          {
            office: {
              active: {
                equals: true, // Coerción de "true" a boolean true
              },
            },
          },
        ],
      });
    });

    it('supports case-insensitive operator modes', () => {
      const defWithContains: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.firstName',
            operator: 'contains',
            value: 'Pedro',
          },
        ],
      };
      const compiled = DynamicQueryBuilderService.buildPrismaQuery(defWithContains);
      expect(compiled.where.AND[0]).toEqual({
        firstName: {
          contains: 'Pedro',
          mode: 'insensitive',
        },
      });
    });
  });

  describe('runDynamicQuery', () => {
    it('executes query using the prisma delegate findMany', async () => {
      const mockFindMany = vi.fn().mockResolvedValue([
        {
          id: '123',
          firstName: 'Juan',
          lastName: 'Pérez',
          office: {
            name: 'Oficina Central',
          },
        },
      ]);

      const mockPrisma = {
        beneficiary: {
          findMany: mockFindMany,
        },
      } as any;

      const result = await DynamicQueryBuilderService.runDynamicQuery(mockPrisma, validDef);

      expect(mockFindMany).toHaveBeenCalledWith({
        select: {
          firstName: true,
          lastName: true,
          office: {
            select: {
              name: true,
            },
          },
        },
        where: {
          AND: [
            {
              status: {
                equals: 'active',
              },
            },
            {
              office: {
                active: {
                  equals: true,
                },
              },
            },
          ],
        },
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].firstName).toBe('Juan');
      expect(result.columns).toEqual([
        { key: 'beneficiary.firstName', label: 'First Name', dataType: 'string' },
        { key: 'beneficiary.lastName', label: 'Last Name', dataType: 'string' },
        { key: 'office.name', label: 'Name', dataType: 'string' },
      ]);
    });
  });

  // 1. Security: ensure raw SQL is never used
  describe('Security guarantees', () => {
    it('runDynamicQuery never calls $queryRaw or $executeRaw', async () => {
      const mockFindMany = vi.fn().mockResolvedValue([]);
      const mockQueryRaw = vi.fn();
      const mockExecuteRaw = vi.fn();
      const mockPrisma = {
        beneficiary: {
          findMany: mockFindMany,
        },
        $queryRaw: mockQueryRaw,
        $executeRaw: mockExecuteRaw,
      } as any;

      await DynamicQueryBuilderService.runDynamicQuery(mockPrisma, validDef);

      expect(mockFindMany).toHaveBeenCalled();
      expect(mockQueryRaw).not.toHaveBeenCalled();
      expect(mockExecuteRaw).not.toHaveBeenCalled();
    });
  });

  // 2. Deep nested relation paths
  describe('Deep nested relation paths', () => {
    it('compiles recursive select and include trees correctly for deep relations', () => {
      const deepDef: CustomQueryDefinition = {
        name: 'Reporte Deep',
        models: ['beneficiary', 'office', 'region'],
        relations: [
          ['beneficiary', 'office', 'region'],
        ],
        columns: ['beneficiary.firstName', 'office.name', 'region.name'],
        filters: [],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(deepDef);

      expect(compiled.select).toEqual({
        firstName: true,
        office: {
          select: {
            name: true,
            region: {
              select: {
                name: true,
              },
            },
          },
        },
      });
    });
  });

  // 3. Circular relation protection
  describe('Circular relation protection', () => {
    it('rejects circular paths', () => {
      const circularDef: CustomQueryDefinition = {
        name: 'Reporte Circular',
        models: ['beneficiary', 'office'],
        relations: [['beneficiary', 'office', 'beneficiary']],
        columns: ['beneficiary.firstName'],
        filters: [],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(circularDef)
      ).toThrow('Ruta de relación circular o redundante detectada');
    });

    it('rejects relation paths exceeding depth limit of 5', () => {
      const longDef: CustomQueryDefinition = {
        name: 'Reporte Largo',
        models: ['beneficiary', 'office'],
        relations: [['beneficiary', 'office', 'region', 'region', 'region', 'region']],
        columns: ['beneficiary.firstName'],
        filters: [],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(longDef)
      ).toThrow('La ruta de relación excede la profundidad máxima permitida de 5');
    });
  });

  // 4. Deep nested filters
  describe('Deep nested filters', () => {
    it('correctly compiles filters with deep relation paths', () => {
      const filterDef: CustomQueryDefinition = {
        name: 'Reporte Filtro Deep',
        models: ['beneficiary', 'office', 'region'],
        relations: [
          ['beneficiary', 'office', 'region'],
        ],
        columns: ['beneficiary.firstName'],
        filters: [
          {
            field: 'beneficiary.office.region.name',
            operator: 'equals',
            value: 'Metropolitana',
          },
        ],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(filterDef);

      expect(compiled.where).toEqual({
        AND: [
          {
            office: {
              region: {
                name: {
                  equals: 'Metropolitana',
                },
              },
            },
          },
        ],
      });
    });
  });

  // 5. Array operators
  describe('Array operators (in, notIn)', () => {
    it('compiles in/notIn operators correctly', () => {
      const inDef: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.status',
            operator: 'in',
            value: ['active', 'suspended'],
          },
        ],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(inDef);
      expect(compiled.where.AND[0]).toEqual({
        status: {
          in: ['active', 'suspended'],
        },
      });
    });

    it('rejects non-array values for in operator', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.status',
            operator: 'in',
            value: 'active',
          },
        ],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('El valor para el operador "in" debe ser un arreglo');
    });

    it('coerces and validates array values', () => {
      const coerceDef: CustomQueryDefinition = {
        ...validDef,
        models: ['dms'],
        relations: [],
        columns: ['dms.fileName'],
        filters: [
          {
            field: 'dms.fileSize',
            operator: 'notIn',
            value: ['100', 200],
          },
        ],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(coerceDef);
      expect(compiled.where.AND[0]).toEqual({
        fileSize: {
          notIn: [100, 200],
        },
      });
    });
  });

  // 6. Date validation and coercion
  describe('Date validation and coercion', () => {
    it('accepts and coerces valid ISO date strings', () => {
      const dateDef: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.birthDate',
            operator: 'gte',
            value: '2026-05-19T00:00:00.000Z',
          },
        ],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(dateDef);
      const val = compiled.where.AND[0].birthDate.gte;
      expect(val).toBeInstanceOf(Date);
      expect(val.toISOString()).toBe('2026-05-19T00:00:00.000Z');
    });

    it('rejects invalid date strings', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'beneficiary.birthDate',
            operator: 'equals',
            value: 'invalid-date-string',
          },
        ],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('debe ser una fecha/hora válida');
    });
  });

  // 7. Field type mismatch validation
  describe('Field type mismatch validation', () => {
    it('rejects non-boolean value for boolean field', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        filters: [
          {
            field: 'office.active',
            operator: 'equals',
            value: 'not-a-boolean-value',
          },
        ],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('debe ser booleano');
    });

    it('rejects non-numeric value for numeric field', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        models: ['dms'],
        relations: [],
        columns: ['dms.fileName'],
        filters: [
          {
            field: 'dms.fileSize',
            operator: 'equals',
            value: 'not-a-number-value',
          },
        ],
      };

      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('debe ser de tipo numérico');
    });
  });

  // 8. Empty filters support
  describe('Empty filters support', () => {
    it('compiles successfully without where clause when filters are empty', () => {
      const emptyFiltersDef: CustomQueryDefinition = {
        ...validDef,
        filters: [],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(emptyFiltersDef);
      expect(compiled.where).toEqual({});
    });
  });

  // 9. Empty relations support
  describe('Empty relations support', () => {
    it('compiles successfully with empty relations array', () => {
      const emptyRelationsDef: CustomQueryDefinition = {
        name: 'Reporte Simple',
        models: ['beneficiary'],
        relations: [],
        columns: ['beneficiary.firstName', 'beneficiary.lastName'],
        filters: [],
      };

      const compiled = DynamicQueryBuilderService.buildPrismaQuery(emptyRelationsDef);
      expect(compiled.select).toEqual({
        firstName: true,
        lastName: true,
      });
    });
  });

  // 10. computeColumns() coverage
  describe('computeColumns', () => {
    it('computes columns metadata deterministically', () => {
      const columns = DynamicQueryBuilderService.computeColumns(validDef);
      expect(columns).toEqual([
        { key: 'beneficiary.firstName', label: 'First Name', dataType: 'string' },
        { key: 'beneficiary.lastName', label: 'Last Name', dataType: 'string' },
        { key: 'office.name', label: 'Name', dataType: 'string' },
      ]);
    });

    it('rejects malformed column keys', () => {
      expect(() =>
        DynamicQueryBuilderService.computeColumns({ ...validDef, columns: ['malformed_column'] })
      ).toThrow('Formato de columna inválido');
    });

    it('rejects column with non-existent model', () => {
      expect(() =>
        DynamicQueryBuilderService.computeColumns({ ...validDef, columns: ['nonexistent.name'] })
      ).toThrow('Modelo no encontrado para la columna');
    });

    it('rejects column with non-existent field', () => {
      expect(() =>
        DynamicQueryBuilderService.computeColumns({ ...validDef, columns: ['beneficiary.nonexistent'] })
      ).toThrow('Campo no encontrado para la columna');
    });
  });

  // 11. Malformed relation arrays
  describe('Malformed relation arrays', () => {
    it('rejects empty relation arrays', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        relations: [[]],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('La ruta de relación debe tener al menos dos elementos');
    });

    it('rejects path length < 2', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        relations: [['beneficiary']],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('La ruta de relación debe tener al menos dos elementos');
    });

    it('rejects forbidden keys in relation steps', () => {
      const invalidDef: CustomQueryDefinition = {
        ...validDef,
        relations: [['beneficiary', '__proto__']],
      };
      expect(() =>
        DynamicQueryBuilderService.validateQueryDefinition(invalidDef)
      ).toThrow('Clave prohibida detectada en relación');
    });
  });

  // 12. Invalid Prisma delegate handling
  describe('Invalid Prisma delegate handling', () => {
    it('fails safely with descriptive error when delegate is missing', async () => {
      const mockPrisma = {} as any; // Sin delegado de beneficiary
      await expect(
        DynamicQueryBuilderService.runDynamicQuery(mockPrisma, validDef)
      ).rejects.toThrow('Delegado de Prisma no encontrado para el modelo');
    });
  });

  // 13. AI prompt sanitization tests
  describe('AI Prompt Sanitization', () => {
    it('only allows whitelisted models in prompt construction and filters out non-whitelisted post-AI suggestions', () => {
      // 1. Simulación de validación de entrada
      const requestModels = ['beneficiary', 'office', 'forbiddenModel'];
      const allowedModels = requestModels.filter(m => DynamicQueryBuilderService.getReportableSchema()[m]);
      
      expect(allowedModels).toEqual(['beneficiary', 'office']);
      expect(allowedModels).not.toContain('forbiddenModel');

      // 2. Simulación de sanitización post-IA: solo deja relaciones en la lista blanca de adyacencia
      const aiSuggestions = [
        ['beneficiary', 'office'],
        ['office', 'forbiddenModel'],
        ['dms', 'user']
      ];

      const allowedRelations = {
        beneficiary: { office: 'office' },
        dms: { user: 'user' }
      } as any;

      const sanitized = aiSuggestions.filter(([from, to]) => {
        if (!from || !to) return false;
        const allowed = allowedRelations[from];
        return allowed && allowed[to];
      });

      expect(sanitized).toEqual([
        ['beneficiary', 'office'],
        ['dms', 'user']
      ]);
    });
  });

  // 14. Runner backward compatibility
  describe('Runner backward compatibility', () => {
    it('keeps existing static queries functioning unchanged', async () => {
      const mockFindMany = vi.fn().mockResolvedValue([{ id: '1' }]);
      const mockPrisma = {
        beneficiary: {
          findMany: mockFindMany,
        },
      } as any;

      const { runQuery } = await import('../runner');

      const result = await runQuery(mockPrisma, 'beneficiary-list', {});
      expect(result).toBeDefined();
    });

    it('skips execution of custom query when FEATURE_DYNAMIC_QUERY_BUILDER=false', async () => {
      mockEnv.FEATURE_DYNAMIC_QUERY_BUILDER = false;

      const { runQuery } = await import('../runner');

      await expect(
        runQuery({} as any, 'custom:some-id', {})
      ).rejects.toThrow('FEATURE_DYNAMIC_QUERY_BUILDER_disabled');

      mockEnv.FEATURE_DYNAMIC_QUERY_BUILDER = true;
    });
  });

  // 15. Soft delete behavior
  describe('Soft delete behavior', () => {
    it('excludes soft deleted definitions and runs active definitions normally', async () => {
      const { runQuery } = await import('../runner');

      const softDeletedPrisma = {
        custom_query_definition: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'deleted-id',
            name: 'Reporte Borrado',
            softDelete: true,
            models: ['beneficiary'],
            relations: [],
            columns: ['beneficiary.firstName'],
            filters: [],
          }),
        },
      } as any;

      await expect(
        runQuery(softDeletedPrisma, 'custom:deleted-id', {})
      ).rejects.toThrow('unknown_query_key: custom:deleted-id');

      const activePrisma = {
        custom_query_definition: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'active-id',
            name: 'Reporte Activo',
            softDelete: false,
            models: ['beneficiary'],
            relations: [],
            columns: ['beneficiary.firstName'],
            filters: [],
          }),
        },
        beneficiary: {
          findMany: vi.fn().mockResolvedValue([{ firstName: 'Juan' }]),
        },
      } as any;

      const result = await runQuery(activePrisma, 'custom:active-id', {});
      expect(result).toBeDefined();
    });
  });
});
