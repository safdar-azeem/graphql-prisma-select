import { describe, it, expect } from 'vitest'
import { prismaSelect } from './index'
import {
  parse,
  buildSchema,
  GraphQLResolveInfo,
  Kind,
  OperationDefinitionNode,
  FieldNode,
} from 'graphql'

// Helper to create a mock GraphQLResolveInfo
const createMockInfo = (query: string, variables: Record<string, any> = {}): GraphQLResolveInfo => {
  const schema = buildSchema(`
    type User {
      id: ID!
      email: String!
      name: String
      posts: [Post!]!
      profile: Profile
    }
    type Post {
      id: ID!
      title: String!
      content: String
      author: User!
      comments: [Comment!]!
      categories: [Category!]!
    }
    type Profile {
      bio: String
      avatar: String
    }
    type Comment {
      id: ID!
      text: String!
      author: User!
    }
    type Category {
      id: ID!
      name: String!
    }
    type Query {
      users: [User!]!
      user(id: ID!): User
    }
  `)

  const document = parse(query)
  const operation = document.definitions.find(
    (def) => def.kind === Kind.OPERATION_DEFINITION
  ) as OperationDefinitionNode

  const fragments: any = {}
  document.definitions.forEach((def) => {
    if (def.kind === Kind.FRAGMENT_DEFINITION) {
      fragments[def.name.value] = def
    }
  })

  // Mocking the info object structure partially
  // We mainly need fieldNodes and fragments for our utility
  const fieldNode = operation.selectionSet.selections[0] as FieldNode

  return {
    fieldName: fieldNode.name.value,
    fieldNodes: [fieldNode],
    returnType: schema.getType('User') as any,
    parentType: schema.getType('Query') as any,
    path: { prev: undefined, key: 'users', typename: 'Query' },
    schema,
    fragments,
    rootValue: {},
    operation,
    variableValues: variables,
  } as unknown as GraphQLResolveInfo
}

describe('prismaSelect', () => {
  it('should select primitive fields', () => {
    const query = `
      query {
        users {
          id
          email
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)
    console.log('result :>> ', result)
    expect(result).toEqual({
      id: true,
      email: true,
    })
  })

  it('should handle nested relations', () => {
    const query = `
      query {
        users {
          id
          posts {
            title
            content
          }
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)

    expect(result).toEqual({
      id: true,
      posts: {
        select: {
          title: true,
          content: true,
        },
      },
    })
  })

  it('should handle fragments', () => {
    const query = `
      query {
        users {
          ...UserInfo
        }
      }
      fragment UserInfo on User {
        id
        name
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)

    expect(result).toEqual({
      id: true,
      name: true,
    })
  })

  it('should handle inline fragments', () => {
    const query = `
      query {
        users {
          id
          ... on User {
            email
          }
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)

    expect(result).toEqual({
      id: true,
      email: true,
    })
  })

  it('should exclude specified fields', () => {
    const query = `
      query {
        users {
          id
          email
          __typename
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info, { excludeFields: ['email'] })

    // __typename is excluded by default in our implementation
    expect(result).toEqual({
      id: true,
    })
  })

  it('should handle deeply nested selections', () => {
    const query = `
      query {
        users {
          posts {
            comments {
              text
            }
          }
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)

    expect(result).toEqual({
      posts: {
        select: {
          comments: {
            select: {
              text: true,
            },
          },
        },
      },
    })
  })
  it('should handle complex nested relations with multiple tables', () => {
    // Schema representing User -> Posts -> Comments -> Author -> Profile
    const query = `
      query {
        users {
          id
          email
          profile {
            bio
            avatar
          }
          posts {
            id
            title
            content
            categories {
              id
              name
            }
            comments {
              id
              text
              author {
                id
                name
                profile {
                  avatar
                }
              }
            }
          }
        }
      }
    `
    const info = createMockInfo(query)
    const result = prismaSelect(info)

    expect(result).toEqual({
      id: true,
      email: true,
      profile: {
        select: {
          bio: true,
          avatar: true,
        },
      },
      posts: {
        select: {
          id: true,
          title: true,
          content: true,
          categories: {
            select: {
              id: true,
              name: true,
            },
          },
          comments: {
            select: {
              id: true,
              text: true,
              author: {
                select: {
                  id: true,
                  name: true,
                  profile: {
                    select: {
                      avatar: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    })
  })
})
